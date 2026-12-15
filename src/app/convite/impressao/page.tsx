import type { Metadata } from "next";
import Impressao from "./Impressao";

export const metadata: Metadata = {
  title: "Lista para imprimir · Premiação de fim de ano Markup",
  robots: { index: false, follow: false },
};

type Busca = Promise<Record<string, string | string[] | undefined>>;

export default async function ImpressaoPage({ searchParams }: { searchParams: Busca }) {
  return <Impressao previa={"previa" in (await searchParams)} />;
}
