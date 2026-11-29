import "./globals.css";
import type { Metadata } from "next";
import { AppProvider } from "@/components/AppContext";
import Shell from "@/components/Shell";
export const metadata: Metadata = { title: "CampusFest Growth Center", description: "Attendee growth command center with AI copilot" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en"><body><AppProvider><Shell>{children}</Shell></AppProvider></body></html>
  );
}
