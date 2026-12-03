import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { EVENTO } from "./evento";
import { limparTexto, supabaseConfigurado } from "./util";

// Código do link pessoal: 6 caracteres sem os ambíguos (0/O, 1/I/L).
export const CODIGO_VALIDO = /^[A-Za-z2-9]{6}$/;

/** Nome do convidado a partir do código do link (busca no servidor; vazio se não achar). */
export const nomeDoCodigo = cache(async (codigo: string): Promise<string> => {
  if (!CODIGO_VALIDO.test(codigo) || !supabaseConfigurado) return "";
  try {
    const supabase = await createClient();
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    const { data, error } = await (supabase as any).rpc("convidado_por_codigo", { p_codigo: codigo, p_evento: EVENTO.evento_id });
    if (error || typeof data !== "string") return "";
    return limparTexto(data).slice(0, 80);
  } catch {
    return "";
  }
});
