import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ExamLens AI · Know what matters", template: "%s · ExamLens AI" },
  description: "Know what matters before your next exam. Turn past papers and your syllabus into evidence-backed study priorities.",
  applicationName: "ExamLens AI",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><body>{children}</body></html>;
}
