import type { Metadata } from "next";

const title = "URL Shortener";
const description =
  "Create short links with QR codes and optional privacy-friendly visit counts and country statistics.";

export const metadata: Metadata = {
  title,
  description,
  keywords: ["URL shortener", "short link generator", "QR code short link"],
  alternates: {
    canonical: "/l",
  },
  openGraph: {
    title,
    description,
    url: "/l",
  },
};

export default function ShortenerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
