import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Edit Sticker Set",
  robots: {
    index: false,
    follow: false,
  },
};

export default function StickerSetEditorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
