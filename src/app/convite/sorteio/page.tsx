import type { Metadata } from "next";
import Sorteio from "./Sorteio";

export const metadata: Metadata = {
  title: "Sorteio · Premiação de fim de ano Markup",
  robots: { index: false, follow: false },
};

type Busca = Promise<Record<string, string | string[] | undefined>>;

export default async function SorteioPage({ searchParams }: { searchParams: Busca }) {
  return <Sorteio previa={"previa" in (await searchParams)} />;
}
