import type { Metadata } from "next";
import ConviteCarta from "../ConviteCarta";
import { nomeDoCodigo } from "../convidado";

// Link pessoal com código: /convite/K7M2QX (o nome não aparece no link).
type Params = Promise<{ codigo: string }>;
type Busca = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const nome = await nomeDoCodigo((await params).codigo);
  return {
    title: nome ? `${nome}, você é nosso convidado · Markup Incorporações` : "Convite · Markup Incorporações",
    robots: { index: false, follow: false },
  };
}

export default async function ConvitePorCodigo({ params, searchParams }: { params: Params; searchParams: Busca }) {
  const [{ codigo }, busca] = await Promise.all([params, searchParams]);
  const nome = await nomeDoCodigo(codigo);
  // Código só segue para a confirmação se for de um convidado de verdade
  return <ConviteCarta nome={nome} previa={"previa" in busca} codigo={nome ? codigo.toUpperCase() : undefined} />;
}
