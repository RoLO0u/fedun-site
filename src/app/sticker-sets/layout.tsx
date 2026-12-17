import type { Metadata } from "next";

const title = "Telegram Sticker Sets Manager";
const description =
  "View, create, reorder stickers, and manage thumbnails for your Telegram sticker packs online with Sticker Packs Bot.";

export const metadata: Metadata = {
  title,
  description,
  keywords: [
    "Telegram sticker sets",
    "Telegram sticker pack editor",
    "reorder Telegram stickers",
    "Telegram sticker pack manager",
  ],
  alternates: {
    canonical: "/sticker-sets",
  },
  openGraph: {
    title,
    description,
    url: "/sticker-sets",
  },
};

export default function StickerSetsRouteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
