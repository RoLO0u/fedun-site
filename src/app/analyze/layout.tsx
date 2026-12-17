import type { Metadata } from "next";

const title = "Telegram Group Chat Analyzer";
const description =
  "Analyze Telegram JSON chat exports locally in your browser. Explore message activity over time, participant statistics, reactions, and most used words without uploading your chat data.";

export const metadata: Metadata = {
  title,
  description,
  keywords: [
    "Telegram chat analyzer",
    "Telegram group chat statistics",
    "Telegram JSON export analyzer",
    "analyze Telegram chat history",
  ],
  alternates: {
    canonical: "/analyze",
  },
  openGraph: {
    title,
    description,
    url: "/analyze",
  },
};

export default function AnalyzeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
