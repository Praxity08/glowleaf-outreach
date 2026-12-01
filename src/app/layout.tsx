import type { Metadata } from "next";
import { Bricolage_Grotesque, DM_Mono, DM_Sans } from "next/font/google";
import { Background } from "@/components/Background";
import { Nav } from "@/components/Nav";
import "./globals.css";

const sans = DM_Sans({ variable: "--font-sans", subsets: ["latin"] });
const display = Bricolage_Grotesque({ variable: "--font-display", subsets: ["latin"], weight: ["500", "700", "800"] });
const mono = DM_Mono({ variable: "--font-mono", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "Glowleaf · Creator Outreach",
  description: "Upload a campaign roster; the agent invites creators, negotiates within approved fees and reports back once.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${mono.variable}`}>
      <body>
        <div style={{ position: "relative", minHeight: "100vh" }}>
          <Background />
          <Nav />
          {children}
        </div>
      </body>
    </html>
  );
}
