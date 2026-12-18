import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/authenticate";
import {
  WEBM_SIGNATURE,
  WebmEncodeError,
  encodeWebmToSquare100,
} from "../webmEncoder";

const MAX_VIDEO_SIZE = 4 * 1024 * 1024;
const MAX_REQUEST_SIZE = MAX_VIDEO_SIZE + 64 * 1024;

const TARGET_CONFIGS = {
  custom_emoji: {
    maxSize: 64 * 1000,
    maxDuration: 3,
    bitrates: [180_000, 140_000, 100_000, 72_000, 50_000, 32_000, 20_000, 12_000],
    sizeLimitLabel: "64 KB WEBM custom emoji",
  },
  thumbnail: {
    maxSize: 32 * 1000,
    maxDuration: 1,
    bitrates: [48_000, 32_000, 24_000, 16_000, 8_000],
    sizeLimitLabel: "32 KB WEBM thumbnail",
  },
} as const;

export const runtime = "nodejs";

export const POST = withAuth(async (request: NextRequest) => {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_SIZE) {
    return NextResponse.json(
      { error: "Choose a WEBM video smaller than 4 MB." },
      { status: 413 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid video encoding request." }, { status: 400 });
  }

  const videoFile = formData.get("video");
  const targetValue = formData.get("target");
  const target = targetValue === "thumbnail" ? "thumbnail" : "custom_emoji";

  if (!(videoFile instanceof File)) {
    return NextResponse.json({ error: "Provide a WEBM video file." }, { status: 400 });
  }

  if (videoFile.size > MAX_VIDEO_SIZE) {
    return NextResponse.json(
      { error: "Choose a WEBM video smaller than 4 MB." },
      { status: 413 },
    );
  }

  if (videoFile.size < WEBM_SIGNATURE.length) {
    return NextResponse.json({ error: "Provide a valid WEBM video." }, { status: 400 });
  }

  const videoBuffer = Buffer.from(await videoFile.arrayBuffer());
  if (!videoBuffer.subarray(0, WEBM_SIGNATURE.length).equals(WEBM_SIGNATURE)) {
    return NextResponse.json({ error: "The uploaded file is not a valid WEBM video." }, { status: 400 });
  }

  try {
    const result = await encodeWebmToSquare100(videoBuffer, TARGET_CONFIGS[target]);
    return new NextResponse(new Uint8Array(result.buffer), {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "video/webm",
        "X-Webm-Converted": result.converted ? "1" : "0",
        "X-Webm-Trimmed": result.trimmed ? "1" : "0",
      },
    });
  } catch (error) {
    if (error instanceof WebmEncodeError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.warn("Could not encode emoji WEBM:", error);
    return NextResponse.json(
      {
        error: error instanceof Error
          ? error.message
          : "Could not encode the WEBM video.",
      },
      { status: 500 },
    );
  }
});
