import type { Metadata } from "next";
import { Rajdhani, IBM_Plex_Sans_Condensed, JetBrains_Mono } from "next/font/google";
import "./globals.css";

import { SocketProvider } from "@/components/providers/SocketProvider";

const fontRajdhani = Rajdhani({
  variable: "--font-rajdhani",
  weight: ["300", "500", "700"],
  subsets: ["latin"],
});

const fontPlex = IBM_Plex_Sans_Condensed({
  variable: "--font-plex",
  weight: ["300", "500", "700"],
  subsets: ["latin"],
});

const fontMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Mutex Coordination",
  description: "Real-time interview coordination system",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className={`${fontRajdhani.variable} ${fontPlex.variable} ${fontMono.variable} antialiased`}
      >
        <SocketProvider>
          {children}
        </SocketProvider>
      </body>
    </html>
  );
}
