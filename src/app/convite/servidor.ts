import { createHash, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

// Apoio das rotas internas do convite (/api/convite/*): só no servidor, com a chave de serviço.
// Senha = a mesma da lista (hash em almoco_config.senha_lista). O Uazapi e as travas da fila
// ficam em disparo_canal (src/lib/disparos/servidor.ts); o token nunca volta para o navegador.

/* eslint-disable @typescript-eslint/no-explicit-any */
export const banco = () => createAdminClient() as any;

export async function lerConfig(chaves: string[]): Promise<Record<string, string>> {
  const { data } = await banco().from("almoco_config").select("chave, valor").in("chave", chaves);
  return Object.fromEntries(((data as { chave: string; valor: string }[]) || []).map((r) => [r.chave, r.valor]));
}

export async function senhaConfere(senha: unknown): Promise<boolean> {
  if (typeof senha !== "string" || !senha) return false;
  const { senha_lista } = await lerConfig(["senha_lista"]);
  if (!senha_lista) return false;
  const digitada = Buffer.from(createHash("sha256").update(senha).digest("hex"));
  const guardada = Buffer.from(senha_lista);
  return digitada.length === guardada.length && timingSafeEqual(digitada, guardada);
}
