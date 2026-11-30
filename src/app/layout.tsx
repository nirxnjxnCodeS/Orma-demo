import type { Metadata, Viewport } from "next";
import { Crimson_Text, DM_Sans, Noto_Sans_Malayalam } from "next/font/google";
import "./globals.css";

/* DM Sans for reading, Crimson Text for the moments that should feel set
   rather than rendered: names, times, headings. Atkinson was chosen for
   low-vision readers, but the patient never sees this screen — her family
   and the people watching the demo do. */
const sans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm",
  display: "swap",
});

const serif = Crimson_Text({
  weight: ["400", "600", "700"],
  style: ["normal", "italic"],
  subsets: ["latin"],
  variable: "--font-crimson",
  display: "swap",
});

const notoMl = Noto_Sans_Malayalam({
  subsets: ["malayalam"],
  variable: "--font-noto-ml",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Orma",
  description: "A phone call that leaves a medicine record behind.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f7f3eb",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} ${notoMl.variable}`}>
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>
  );
}
