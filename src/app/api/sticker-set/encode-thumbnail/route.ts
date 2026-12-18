import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/authenticate";
import {
  WEBM_SIGNATURE,
  encodeWebmToSquare100,
  runFfmpeg,
} from "../webmEncoder";

const MAX_REQUEST_SIZE = 2 * 1024 * 1024 + 64 * 1024;
const MAX_FRAME_SIZE = 2 * 1024 * 1024;
const MAX_VIDEO_SIZE = 256 * 1024;
const MAX_WEBM_SIZE = 32 * 1024;
const MAX_OUTPUT_SIZE = 64 * 1024;
const BITRATES = [32_000, 24_000, 16_000, 8_000];
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export const runtime = "nodejs";

const encodeFrame = async (frame: Buffer) => {
  const directory = await mkdtemp(join(tmpdir(), "fedun-thumbnail-"));
  try {
    const inputPath = join(directory, "frame.png");
    const outputPath = join(directory, "thumbnail.webm");
    await writeFile(inputPath, frame);

    for (const bitrate of BITRATES) {
      await runFfmpeg([
        "-hide_banner",
        "-loglevel", "error",
        "-y",
        "-loop", "1",
        "-framerate", "30",
        "-i", inputPath,
        "-t", "1",
        "-an",
        "-c:v", "libvpx-vp9",
        "-deadline", "realtime",
        "-cpu-used", "8",
        "-row-mt", "1",
        "-b:v", String(bitrate),
        "-pix_fmt", "yuva420p",
        "-auto-alt-ref", "0",
        "-fs", String(MAX_OUTPUT_SIZE),
        outputPath,
      ], { timeoutMs: 15_000 });

      const output = await readFile(outputPath);
      if (output.byteLength <= MAX_WEBM_SIZE) return output;
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }

  throw new Error("Could not encode this thumbnail under Telegram's 32 KB WEBM limit.");
};

const encodeStickerVideo = async (video: Buffer) => {
  const result = await encodeWebmToSquare100(video, {
    maxSize: MAX_WEBM_SIZE,
    maxDuration: 1,
    bitrates: BITRATES,
    sizeLimitLabel: "32 KB WEBM thumbnail",
  });
  return result.buffer;
};

export const POST = withAuth(async (request: NextRequest) => {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_SIZE) {
    return NextResponse.json({ error: "The thumbnail encoding request is too large." }, { status: 413 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid thumbnail encoding request." }, { status: 400 });
  }

  const frameFile = formData.get("frame");
  const stickerFile = formData.get("sticker");
  let encode: () => Promise<Buffer>;
  if (frameFile instanceof File) {
    const canvasSize = Number(formData.get("canvasSize"));
    if (
      frameFile.type !== "image/png" ||
      frameFile.size > MAX_FRAME_SIZE ||
      canvasSize !== 100
    ) {
      return NextResponse.json({ error: "Provide a valid PNG thumbnail frame." }, { status: 400 });
    }

    const frame = Buffer.from(await frameFile.arrayBuffer());
    if (
      frame.length < 24 ||
      !frame.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) ||
      frame.readUInt32BE(16) !== canvasSize ||
      frame.readUInt32BE(20) !== canvasSize
    ) {
      return NextResponse.json(
        { error: "The thumbnail frame must be a square PNG of the requested size." },
        { status: 400 },
      );
    }
    encode = () => encodeFrame(frame);
  } else if (stickerFile instanceof File) {
    if (
      stickerFile.type !== "video/webm" ||
      stickerFile.size > MAX_VIDEO_SIZE ||
      stickerFile.size < WEBM_SIGNATURE.length
    ) {
      return NextResponse.json({ error: "Provide a valid WEBM sticker video." }, { status: 400 });
    }
    const stickerVideo = Buffer.from(await stickerFile.arrayBuffer());
    if (!stickerVideo.subarray(0, WEBM_SIGNATURE.length).equals(WEBM_SIGNATURE)) {
      return NextResponse.json({ error: "The sticker source is not a valid WEBM video." }, { status: 400 });
    }
    encode = () => encodeStickerVideo(stickerVideo);
  } else {
    return NextResponse.json({ error: "Provide a PNG frame or WEBM sticker video." }, { status: 400 });
  }

  try {
    const webm = await encode();
    return new NextResponse(new Uint8Array(webm), {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "video/webm",
      },
    });
  } catch (error) {
    console.warn("Could not encode sticker thumbnail:", error);
    return NextResponse.json(
      {
        error: error instanceof Error
          ? error.message
          : "Could not encode the WEBM thumbnail.",
      },
      { status: 500 },
    );
  }
});
