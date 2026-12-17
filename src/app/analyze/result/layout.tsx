import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Chat Analysis Results",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AnalyzeResultLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
