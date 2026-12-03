import type { Metadata } from "next";
import localFont from "next/font/local";

// Convite da Premiação de fim de ano Markup e lista interna: fora do menu, do sitemap e do Google.
// Fontes embutidas (subconjunto latin do Google Fonts, licença OFL): next/font/google às vezes
// quebra o build no EasyPanel ("next/font/google queries have exactly one entry").
const poppins = localFont({
  variable: "--font-poppins",
  src: [
    { path: "./fontes/poppins-600.woff2", weight: "600", style: "normal" },
    { path: "./fontes/poppins-700.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
});
// Cormorant Garamond vem como fonte variável: um arquivo cobre 400 e 500.
const cormorant = localFont({
  variable: "--font-cormorant",
  src: [
    { path: "./fontes/cormorant-garamond.woff2", weight: "400 500", style: "normal" },
    { path: "./fontes/cormorant-garamond-italic.woff2", weight: "400 500", style: "italic" },
  ],
  display: "swap",
});

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function ConviteLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${poppins.variable} ${cormorant.variable}`}>{children}</div>;
}
