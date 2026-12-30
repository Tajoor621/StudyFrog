import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Study Frog Studio",
  icons: { icon: "/studyfrog-icon.png" },
  description: "Text to picture, picture to picture, picture to video, and enhancement, on your own computer.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
