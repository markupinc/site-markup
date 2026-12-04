import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Disparo de WhatsApp pelo Uazapi com travas anti-bloqueio. Só no servidor (chave de serviço).
// O canal (Uazapi + regras + estado da fila) fica em public.disparo_canal, linha única.
// Toda mensagem passa por disparo_reservar(): a trava vale para o convite e para as campanhas.

/* eslint-disable @typescript-eslint/no-explicit-any */
export const banco = () => createAdminClient() as any;

export interface Regras {
  intervalo_min: number; // segundos
  intervalo_max: number;
  lote: number; // mensagens antes da pausa
  pausa_min: number; // minutos
  pausa_max: number;
  limite_dia: number;
  hora_inicio: number; // 0–23, horário de Maceió
  hora_fim: number; // 1–24
}
const CAMPOS_REGRAS: (keyof Regras)[] = ["intervalo_min", "intervalo_max", "lote", "pausa_min", "pausa_max", "limite_dia", "hora_inicio", "hora_fim"];

export type Motivo = "livre" | "reservado" | "intervalo" | "pausa" | "fora_do_horario" | "limite_do_dia";
export interface Situacao {
  ok: boolean;
  motivo: Motivo;
  agora: string;
  libera_em?: string;
  proximo_em?: string;
  pausa?: boolean;
  no_lote: number;
  lote: number;
  no_dia: number;
  limite_dia: number;
}

/** Endereço do servidor Uazapi: https, sem barra no fim. */
export function normalizarServidor(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url.trim());
    if (u.protocol !== "https:") return null;
    return `${u.origin}${u.pathname}`.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export const tokenMascarado = (token: string) => (token ? `••••${token.slice(-4)}` : "");

async function lerCanal(): Promise<Record<string, any> | null> {
  const { data } = await banco().from("disparo_canal").select("*").eq("id", 1).maybeSingle();
  return data ?? null;
}

export async function situacaoDaFila(reservar = false): Promise<Situacao | null> {
  const { data, error } = await banco().rpc("disparo_reservar", { p_reservar: reservar });
  if (error) return null;
  return data as Situacao;
}

/** O que o navegador pode ver do canal (o token nunca volta inteiro). */
export async function resumoDoCanal() {
  const [c, situacao] = await Promise.all([lerCanal(), situacaoDaFila(false)]);
  const regras = Object.fromEntries(CAMPOS_REGRAS.map((k) => [k, Number(c?.[k] ?? 0)])) as unknown as Regras;
  return {
    ok: true,
    configurado: Boolean(c?.uazapi_url && c?.uazapi_token),
    servidor: (c?.uazapi_url as string) || "",
    token: tokenMascarado((c?.uazapi_token as string) || ""),
    regras: c ? regras : null,
    situacao,
  };
}

/**
 * Salva Uazapi e/ou regras. Devolve o código do erro ou null.
 * corpo.servidor/corpo.token: token em branco mantém o atual.
 * corpo.regras: números inteiros dentro dos limites.
 */
export async function salvarCanal(corpo: Record<string, unknown>): Promise<string | null> {
  const mudar: Record<string, unknown> = {};
  if (corpo.servidor !== undefined || corpo.token !== undefined) {
    const servidor = normalizarServidor(corpo.servidor);
    if (!servidor) return "servidor_invalido";
    const atual = await lerCanal();
    const token = typeof corpo.token === "string" ? corpo.token.trim() : "";
    const tokenFinal = token || (atual?.uazapi_token as string) || "";
    if (tokenFinal.length < 8) return "token_invalido";
    mudar.uazapi_url = servidor;
    mudar.uazapi_token = tokenFinal;
  }
  if (corpo.regras !== undefined) {
    const r = corpo.regras as Record<string, unknown>;
    if (!r || typeof r !== "object") return "regras_invalidas";
    const n: Partial<Regras> = {};
    for (const k of CAMPOS_REGRAS) {
      const v = Number(r[k]);
      if (!Number.isInteger(v)) return "regras_invalidas";
      n[k] = v;
    }
    const x = n as Regras;
    const dentro = (v: number, a: number, b: number) => v >= a && v <= b;
    if (
      !dentro(x.intervalo_min, 5, 600) || !dentro(x.intervalo_max, 5, 600) || x.intervalo_min > x.intervalo_max ||
      !dentro(x.lote, 1, 200) || !dentro(x.pausa_min, 1, 240) || !dentro(x.pausa_max, 1, 240) || x.pausa_min > x.pausa_max ||
      !dentro(x.limite_dia, 1, 2000) || !dentro(x.hora_inicio, 0, 23) || !dentro(x.hora_fim, 1, 24) || x.hora_inicio >= x.hora_fim
    ) {
      return "regras_invalidas";
    }
    Object.assign(mudar, x);
  }
  if (Object.keys(mudar).length === 0) return null;
  const { error } = await banco()
    .from("disparo_canal")
    .upsert({ id: 1, ...mudar, atualizado_em: new Date().toISOString() }, { onConflict: "id" });
  return error ? "falha_ao_salvar" : null;
}

// Respostas do Uazapi que indicam restrição do número: a fila para na hora.
const SINAL_DE_BLOQUEIO = /restri|bloque|banid|\bban|rate.?limit|too many|spam|limite/i;
// Número que não existe / não tem WhatsApp: problema do contato, não do número que envia.
export const NUMERO_INVALIDO =
  /n[aã]o (existe|tem whatsapp|possui whatsapp|est[aá] no whatsapp|[eé] (um )?whatsapp)|not (on|in|registered|a valid)|does ?n.?t exist|not exist|no whatsapp|invalid (number|phone|jid|recipient)|n[uú]mero inv[aá]lido|telefone inv[aá]lido/i;

// Problema da conexão (instância desligada/desconectada): não é culpa do contato, então não pula; para a fila.
const CANAL_FORA = /desconect|disconnect|not connected|n[aã]o conectad|logged ?out|deslogad|qr ?code|instance (not|is not)|inst[aâ]ncia/i;

async function enviarUazapi(servidor: string, token: string, numero: string, texto: string) {
  try {
    const resposta = await fetch(`${servidor}/send/text`, {
      method: "POST",
      headers: { "Content-Type": "application/json", token },
      // delay: mostra "digitando…" antes de enviar; linkPreview: cartão do link
      body: JSON.stringify({ number: `55${numero}`, text: texto, delay: 1500, linkPreview: true }),
      signal: AbortSignal.timeout(25_000),
    });
    const json = await resposta.json().catch(() => ({}));
    if (resposta.ok) return { ok: true as const };
    const detalhe = String(json?.message_ptbr || json?.message || json?.error || `HTTP ${resposta.status}`).slice(0, 300);
    const invalido = NUMERO_INVALIDO.test(detalhe);
    const bloqueio = !invalido && (resposta.status === 429 || SINAL_DE_BLOQUEIO.test(detalhe));
    const canal = !invalido && !bloqueio && (resposta.status === 401 || resposta.status === 403 || CANAL_FORA.test(detalhe));
    return { ok: false as const, detalhe, invalido, bloqueio, canal };
  } catch (e) {
    // Demorou: a mensagem pode ter saído. Pula o contato em vez de arriscar mandar duas vezes.
    if (e instanceof Error && e.name === "TimeoutError") {
      return { ok: false as const, detalhe: "O Uazapi demorou para responder (confira no WhatsApp se chegou).", invalido: false, bloqueio: false, canal: false };
    }
    return { ok: false as const, detalhe: "Não consegui falar com o Uazapi.", invalido: false, bloqueio: false, canal: true };
  }
}

/**
 * Envio com trava. Ordem: confere se já foi → reserva a vez na fila → marca como enviado
 * (atômico) → manda pelo Uazapi → se falhar, desfaz a marca.
 * Devolve { status, corpo } para a rota responder.
 */
export async function enviarComTrava(o: {
  numero: string | null;
  texto: string;
  enviadoEm: string | null; // como está agora no banco
  reenviar: boolean;
  /** Marca enviado_em = agora (só se ainda não enviado, a menos que reenviar). true se marcou. */
  marcar: (agora: string) => Promise<boolean>;
  /** Volta enviado_em ao que era. */
  desfazer: (agora: string) => Promise<void>;
  /** Guarda o motivo da falha (opcional). */
  registrarErro?: (detalhe: string | null) => Promise<void>;
  /** Falha deste contato (número inexistente ou outro erro do envio): marca como pulado com o motivo. */
  aoPular?: (detalhe: string) => Promise<void>;
}): Promise<{ status: number; corpo: Record<string, unknown> }> {
  if (!o.numero) return { status: 400, corpo: { ok: false, erro: "sem_whatsapp" } };
  if (o.enviadoEm && !o.reenviar) return { status: 409, corpo: { ok: false, erro: "ja_enviado", enviado_em: o.enviadoEm } };

  const canal = await lerCanal();
  if (!canal?.uazapi_url || !canal?.uazapi_token) return { status: 400, corpo: { ok: false, erro: "uazapi_nao_configurado" } };

  const vez = await situacaoDaFila(true);
  if (!vez) return { status: 500, corpo: { ok: false, erro: "fila_indisponivel" } };
  if (!vez.ok) return { status: 429, corpo: { ok: false, erro: "aguarde", motivo: vez.motivo, libera_em: vez.libera_em, agora: vez.agora, fila: vez } };

  const agora = new Date().toISOString();
  if (!(await o.marcar(agora))) return { status: 409, corpo: { ok: false, erro: "ja_enviado", enviado_em: o.enviadoEm } };

  const r = await enviarUazapi(canal.uazapi_url, canal.uazapi_token, o.numero, o.texto);
  if (!r.ok) {
    await o.desfazer(agora);
    await o.registrarErro?.(r.detalhe);
    // Restrição do número ou Uazapi fora do ar: a fila para e o contato continua na fila.
    // Qualquer outro erro é deste contato: pula (fica "não enviado") e a fila segue.
    const pulado = !r.bloqueio && !r.canal && Boolean(o.aoPular);
    if (pulado) await o.aoPular!(r.detalhe);
    return {
      status: 502,
      corpo: { ok: false, erro: "uazapi_falhou", detalhe: r.detalhe, bloqueio: r.bloqueio, canal: r.canal, invalido: r.invalido, pulado, fila: vez },
    };
  }
  await o.registrarErro?.(null);
  return { status: 200, corpo: { ok: true, enviado_em: agora, fila: vez } };
}

/** Sessão do painel admin com perfil em admin_profiles. */
export async function adminLogado(): Promise<boolean> {
  const auth = await createClient();
  const {
    data: { user },
  } = await auth.auth.getUser();
  if (!user) return false;
  const { data } = await banco().from("admin_profiles").select("id").eq("id", user.id).maybeSingle();
  return Boolean(data);
}
