import type { Metadata, Viewport } from "next";
import { Rajdhani, Share_Tech_Mono } from "next/font/google";
import "./globals.css";

const mono = Share_Tech_Mono({
  weight: "400",
  subsets: ["latin"],
  variable: "--mono",
});
const numbers = Rajdhani({
  weight: ["300", "500", "700"],
  subsets: ["latin"],
  variable: "--numbers",
});

export const metadata: Metadata = {
  title: "witch.audio",
  description:
    "A pocket studio for techno, house, UK garage, jungle, drum and bass, trance, amapiano, lofi and ambient, and its plugins.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#101111",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${mono.variable} ${numbers.variable}`}>
      <body>{children}</body>
    </html>
  );
}
