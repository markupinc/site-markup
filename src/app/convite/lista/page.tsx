import type { Metadata } from "next";
import ListaConfirmacoes from "./ListaConfirmacoes";

export const metadata: Metadata = {
  title: "Confirmações · Premiação de fim de ano Markup",
  robots: { index: false, follow: false },
};

type Busca = Promise<Record<string, string | string[] | undefined>>;

export default async function ListaPage({ searchParams }: { searchParams: Busca }) {
  return <ListaConfirmacoes previa={"previa" in (await searchParams)} />;
}
