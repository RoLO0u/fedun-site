import { NextResponse } from "next/server";
import { withAuth } from "@/lib/authenticate";
import { getStickerSetCount } from "@/lib/db/stickerSetActions";

export const GET = withAuth(async (_req, session) => {
  const count = await getStickerSetCount(session.user.email);
  return NextResponse.json({ count });
});
