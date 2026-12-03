import type { Metadata } from "next";
import ConviteCarta from "./ConviteCarta";
import { nomeDaUrl } from "./util";

type Busca = Promise<Record<string, string | string[] | undefined>>;
const valor = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ searchParams }: { searchParams: Busca }): Promise<Metadata> {
  const nome = nomeDaUrl(valor((await searchParams).nome));
  return {
    title: nome ? `${nome}, você é nosso convidado · Markup Incorporações` : "Convite · Markup Incorporações",
    robots: { index: false, follow: false },
  };
}

export default async function ConvitePage({ searchParams }: { searchParams: Busca }) {
  const busca = await searchParams;
  return <ConviteCarta nome={nomeDaUrl(valor(busca.nome))} previa={"previa" in busca} />;
}
