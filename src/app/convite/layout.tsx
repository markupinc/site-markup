import type { Metadata } from "next";
import { Poppins, Cormorant_Garamond } from "next/font/google";

// Convite da Premiação de fim de ano Markup e lista interna: fora do menu, do sitemap e do Google.
const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["600", "700"] });
const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function ConviteLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${poppins.variable} ${cormorant.variable}`}>{children}</div>;
}
