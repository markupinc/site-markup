import type { Metadata } from "next";
import EnvioConvites from "./EnvioConvites";

export const metadata: Metadata = {
  title: "Envio dos convites · Premiação de fim de ano Markup",
  robots: { index: false, follow: false },
};

type Busca = Promise<Record<string, string | string[] | undefined>>;

export default async function EnvioPage({ searchParams }: { searchParams: Busca }) {
  return <EnvioConvites previa={"previa" in (await searchParams)} />;
}
