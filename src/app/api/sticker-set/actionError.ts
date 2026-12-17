import { NextResponse } from "next/server";
import { StickerSetActionError } from "@/lib/stickerSetActionError";

const isStickerSetActionError = (
  error: unknown,
): error is { message: string; status: number } => {
  if (error instanceof StickerSetActionError) return true;
  if (
    error &&
    typeof error === "object" &&
    "name" in error &&
    error.name === "StickerSetActionError" &&
    "message" in error &&
    typeof error.message === "string" &&
    "status" in error &&
    typeof error.status === "number"
  ) {
    return true;
  }
  return false;
};

export const stickerSetActionErrorResponse = (error: unknown) => {
  if (isStickerSetActionError(error)) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  console.error("Sticker set action failed:", error);
  const detail =
    process.env.NODE_ENV !== "production" && error instanceof Error && error.message
      ? ` (${error.message})`
      : "";
  return NextResponse.json(
    { error: `The sticker set action failed unexpectedly.${detail}` },
    { status: 500 },
  );
};
