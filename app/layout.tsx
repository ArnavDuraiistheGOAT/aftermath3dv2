import type { Metadata } from "next";
import { Space_Grotesk } from "next/font/google";
import "./globals.css";

const sans = Space_Grotesk({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Aftermath3D — LiDAR + ML Disaster Intelligence",
  description: "House-by-house disaster triage, real-time El Niño risk maps, and instant ML repair cost estimates from LiDAR point clouds and 3D meshes.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <body className="min-h-screen bg-void antialiased">{children}</body>
    </html>
  );
}
