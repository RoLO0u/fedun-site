import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Short Link Dashboard",
  robots: {
    index: false,
    follow: false,
  },
};

export default function ShortenerDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
