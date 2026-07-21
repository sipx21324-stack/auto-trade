import type { Metadata } from "next";
import { Oxanium, Geist_Mono } from "next/font/google";
import "./globals.css";
import RouteLoader from "@/components/RouteLoader";
import Providers from "@/components/Providers";

/** Wide tech sans — pairs with the CELORAX wordmark tracking. */
const oxanium = Oxanium({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const display = Oxanium({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["600", "700"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CELORAX",
  description: "Build beyond limits — automated Bitcoin trading.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${oxanium.variable} ${display.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex h-full flex-col">
        <Providers>
          <RouteLoader />
          {children}
        </Providers>
      </body>
    </html>
  );
}
