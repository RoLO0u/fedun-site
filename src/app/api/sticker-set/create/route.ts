import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/authenticate";
import { createStickerSet } from "@/lib/db/stickerSetActions";
import { stickerSetActionErrorResponse } from "../actionError";

const MAX_REQUEST_SIZE = 512 * 1024 + 64 * 1024;

export const POST = withAuth(async (request: NextRequest, session) => {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_SIZE) {
    return NextResponse.json(
      { error: "The upload request is too large." },
      { status: 413 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const title = formData.get("title");
  const shortNameValue = formData.get("shortName");
  const stickerType = formData.get("stickerType");
  const emojiListValue = formData.get("emojiList");
  const file = formData.get("sticker");

  if (
    typeof title !== "string" ||
    (shortNameValue !== null && typeof shortNameValue !== "string") ||
    typeof emojiListValue !== "string" ||
    !(file instanceof File)
  ) {
    return NextResponse.json(
      { error: "Title, emoji list, and first sticker file are required." },
      { status: 400 },
    );
  }

  const shortName = typeof shortNameValue === "string" ? shortNameValue : "";

  const normalizedType = stickerType === "custom_emoji" ? "custom_emoji" : "regular";

  let emojiList: unknown;
  try {
    emojiList = JSON.parse(emojiListValue);
  } catch {
    return NextResponse.json({ error: "Invalid emoji list." }, { status: 400 });
  }

  if (
    !Array.isArray(emojiList) ||
    emojiList.some((emoji) => typeof emoji !== "string")
  ) {
    return NextResponse.json({ error: "Invalid emoji list." }, { status: 400 });
  }

  try {
    const result = await createStickerSet(
      session.user.email,
      title,
      shortName,
      normalizedType,
      file,
      emojiList,
    );
    return NextResponse.json({ success: true, name: result.name });
  } catch (error) {
    return stickerSetActionErrorResponse(error);
  }
});
