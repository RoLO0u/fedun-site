import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

export const WEBM_SIGNATURE = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);

export type WebmProbeInfo = {
  codec: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  duration: number | null;
  hasAudio: boolean;
};

export class WebmEncodeError extends Error {
  constructor(
    message: string,
    public readonly status: number = 500,
  ) {
    super(message);
    this.name = "WebmEncodeError";
  }
}

export const runFfmpeg = (
  args: string[],
  options?: { allowNonZero?: boolean; timeoutMs?: number },
) =>
  new Promise<string>((resolve, reject) => {
    if (!ffmpegPath) {
      reject(new WebmEncodeError("FFmpeg is not available on this server.", 500));
      return;
    }

    const timeoutMs = options?.timeoutMs ?? 20_000;
    const child = spawn(ffmpegPath, args, {
      stdio: ["ignore", "ignore", "pipe"],
    });
    let stderr = "";
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    child.stderr.on("data", (chunk: Buffer | string) => {
      stderr = `${stderr}${chunk}`.slice(-4000);
    });
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("close", (code, signal) => {
      clearTimeout(timeout);
      if (timedOut) {
        reject(
          new WebmEncodeError(
            `VP9 video encoding exceeded the ${Math.round(timeoutMs / 1000)} second time limit.`,
            504,
          ),
        );
      } else if (code !== 0 && !options?.allowNonZero) {
        reject(new WebmEncodeError(stderr.trim() || `FFmpeg exited with ${signal ?? code}.`, 500));
      } else {
        resolve(stderr);
      }
    });
  });

const parseProbeStderr = (stderr: string): WebmProbeInfo => {
  let duration: number | null = null;
  const durationMatch = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (durationMatch) {
    const hours = Number(durationMatch[1]);
    const minutes = Number(durationMatch[2]);
    const seconds = Number(durationMatch[3]);
    const total = hours * 3600 + minutes * 60 + seconds;
    if (Number.isFinite(total)) {
      duration = total;
    }
  }

  let codec: string | null = null;
  let width: number | null = null;
  let height: number | null = null;
  let fps: number | null = null;
  let hasAudio = false;

  for (const line of stderr.split(/\r?\n/)) {
    if (/Stream #\d+:\d+[^:\n]*:\s*Audio:/i.test(line)) {
      hasAudio = true;
      continue;
    }

    const videoMatch = line.match(/Stream #\d+:\d+[^:\n]*:\s*Video:\s*(.+)/i);
    if (videoMatch && !codec) {
      const details = videoMatch[1];
      const codecMatch = details.match(/^([a-zA-Z0-9_-]+)/);
      if (codecMatch) {
        codec = codecMatch[1].toLowerCase();
      }
      const dimMatch = details.match(/(?:^|,\s*)(\d{2,5})x(\d{2,5})(?:[\s,\[]|$)/);
      if (dimMatch) {
        width = Number(dimMatch[1]);
        height = Number(dimMatch[2]);
      }
      const fpsMatch = details.match(/(\d+(?:\.\d+)?)\s*(?:fps|tbr)\b/);
      if (fpsMatch) {
        const parsedFps = Number(fpsMatch[1]);
        if (Number.isFinite(parsedFps) && parsedFps > 0) {
          fps = parsedFps;
        }
      }
    }
  }

  return { codec, width, height, fps, duration, hasAudio };
};

export const probeWebm = async (inputPath: string): Promise<WebmProbeInfo> => {
  const stderr = await runFfmpeg(["-hide_banner", "-i", inputPath], {
    allowNonZero: true,
    timeoutMs: 10_000,
  });
  return parseProbeStderr(stderr);
};

export const getWebmInputDecoderArgs = (codec: string | null): string[] => {
  if (codec === "vp9") return ["-c:v", "libvpx-vp9"];
  if (codec === "vp8") return ["-c:v", "libvpx"];
  return [];
};

export const encodeWebmToSquare100 = async (
  video: Buffer,
  options: {
    maxSize: number;
    maxDuration: number;
    bitrates: readonly number[];
    sizeLimitLabel: string;
  },
): Promise<{ buffer: Buffer; converted: boolean; trimmed: boolean }> => {
  const directory = await mkdtemp(join(tmpdir(), "fedun-webm-"));
  try {
    const inputPath = join(directory, "input.webm");
    const outputPath = join(directory, "output.webm");
    await writeFile(inputPath, video);

    const probe = await probeWebm(inputPath);
    if (!probe.codec || !probe.width || !probe.height) {
      throw new WebmEncodeError("The uploaded WEBM does not contain a valid video stream.", 400);
    }

    const isAlreadyCompliant =
      probe.codec === "vp9" &&
      probe.width === 100 &&
      probe.height === 100 &&
      !probe.hasAudio &&
      probe.fps !== null &&
      probe.fps <= 30 &&
      probe.duration !== null &&
      probe.duration > 0 &&
      probe.duration <= options.maxDuration &&
      video.byteLength <= options.maxSize;

    if (isAlreadyCompliant) {
      return { buffer: video, converted: false, trimmed: false };
    }

    const buildVideoFilter = (targetFps: number | null) => {
      const fpsFilter = targetFps !== null ? `fps=${targetFps},` : "";
      return `${fpsFilter}format=yuva420p,scale=100:100:force_original_aspect_ratio=decrease:flags=lanczos,pad=100:100:(ow-iw)/2:(oh-ih)/2:color=black@0`;
    };
    const defaultFps = probe.fps === null || probe.fps > 30 ? 30 : null;
    const trimmed = probe.duration !== null && probe.duration > options.maxDuration + 0.05;
    const decoderArgs = getWebmInputDecoderArgs(probe.codec);

    const encodeAttempt = async (bitrate: number, targetFps: number | null) => {
      await runFfmpeg([
        "-hide_banner",
        "-loglevel", "error",
        "-y",
        ...decoderArgs,
        "-i", inputPath,
        "-t", String(options.maxDuration),
        "-an",
        "-vf", buildVideoFilter(targetFps),
        "-c:v", "libvpx-vp9",
        "-deadline", "good",
        "-cpu-used", "4",
        "-row-mt", "1",
        "-b:v", String(bitrate),
        "-pix_fmt", "yuva420p",
        "-auto-alt-ref", "0",
        outputPath,
      ]);

      const output = await readFile(outputPath);
      return output.byteLength > 0 && output.byteLength <= options.maxSize ? output : null;
    };

    for (const bitrate of options.bitrates) {
      const output = await encodeAttempt(bitrate, defaultFps);
      if (output) {
        return { buffer: output, converted: true, trimmed };
      }
    }

    if (probe.fps === null || probe.fps > 15) {
      for (const bitrate of [24_000, 12_000]) {
        const output = await encodeAttempt(bitrate, 15);
        if (output) {
          return { buffer: output, converted: true, trimmed };
        }
      }
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }

  throw new WebmEncodeError(
    `Could not encode this video under Telegram's ${options.sizeLimitLabel} limit.`,
    422,
  );
};
