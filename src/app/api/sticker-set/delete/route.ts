import { NextRequest, NextResponse } from "next/server";
import { withAuth } from "@/lib/authenticate";
import { deleteStickerSet } from "@/lib/db/stickerSetActions";
import { stickerSetActionErrorResponse } from "../actionError";

export const POST = withAuth(async (request: NextRequest, session) => {
  const body: unknown = await request.json().catch(() => null);
  if (
    !body ||
    typeof body !== "object" ||
    !("setName" in body) ||
    typeof body.setName !== "string" ||
    !body.setName
  ) {
    return NextResponse.json(
      { error: "Sticker set name is required." },
      { status: 400 },
    );
  }

  try {
    const success = await deleteStickerSet(session.user.email, body.setName);
    return NextResponse.json({ success });
  } catch (error) {
    return stickerSetActionErrorResponse(error);
  }
});
