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
  metadataBase: new URL("https://celorax.com"),
  title: {
    default: "CELORAX 4369715",
    template: "%s · CELORAX",
  },
  description: "Build beyond limits — automated Bitcoin trading.",
  applicationName: "CELORAX",
  authors: [{ name: "CELORAX", url: "https://celorax.com" }],
  keywords: ["CELORAX", "Bitcoin", "autotrade", "BTC", "trading"],
  icons: {
    icon: [
      { url: "/icon.jpg", type: "image/jpeg" },
      { url: "/brand/celorax-mascot.jpg", type: "image/jpeg" },
    ],
    apple: [{ url: "/apple-icon.jpg", type: "image/jpeg" }],
    shortcut: ["/favicon.jpg"],
  },
  openGraph: {
    type: "website",
    locale: "fa_IR",
    url: "https://celorax.com",
    siteName: "CELORAX",
    title: "CELORAX",
    description: "Build beyond limits — automated Bitcoin trading.",
    images: [
      {
        url: "/brand/celorax-mascot.jpg",
        width: 231,
        height: 237,
        alt: "CELORAX",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "CELORAX",
    description: "Build beyond limits — automated Bitcoin trading.",
    images: ["/brand/celorax-mascot.jpg"],
  },
  alternates: {
    canonical: "https://celorax.com",
  },
  other: {
    enamad: "4369715",
  },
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
