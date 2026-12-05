import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Trade System",
  description: "Trade system pessoal — método Minervini adaptado a opções",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
