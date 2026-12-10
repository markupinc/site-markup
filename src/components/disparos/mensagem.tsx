import type { ReactNode } from "react";

// Funções de apoio dos disparos (navegador): texto das mensagens e leitura das respostas da API.

/** Mostra *negrito* e _itálico_ como no WhatsApp, sem usar HTML. */
export function formatoZap(texto: string): ReactNode[] {
  return texto.split(/(\*[^*\n]+\*|_[^_\n]+_)/g).map((p, i) => {
    if (p.length > 2 && p.startsWith("*") && p.endsWith("*")) return <strong key={i}>{p.slice(1, -1)}</strong>;
    if (p.length > 2 && p.startsWith("_") && p.endsWith("_")) return <em key={i}>{p.slice(1, -1)}</em>;
    return p;
  });
}

const limpar = (v: string) => v.replace(/\s+/g, " ").trim();
export const primeiroNome = (nome: string) => limpar(nome).split(" ")[0] || "";

/** Troca {nome}, {nome_completo} e {link} no texto do modelo. */
export function preencherModelo(texto: string, dados: { nome: string; link?: string | null }): string {
  return texto
    .replaceAll("{nome_completo}", limpar(dados.nome))
    .replaceAll("{nome}", primeiroNome(dados.nome))
    .replaceAll("{link}", dados.link || "");
}

/** dd/mm às hh:mm no horário de Maceió */
export function quando(iso: string): string {
  const partes = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Maceio",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? "";
  return `${p("day")}/${p("month")} às ${p("hour")}:${p("minute")}`;
}

/** hh:mm no horário de Maceió */
export function hora(ms: number): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Maceio", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));
}

/** 1:05:09 / 23:41 / 0:27 */
export function contagem(ms: number): string {
  const t = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export type MotivoEspera = "intervalo" | "pausa" | "fora_do_horario" | "limite_do_dia";

export interface InfoFila {
  agora: string;
  proximo_em?: string;
  libera_em?: string;
  pausa?: boolean;
  motivo?: string;
  no_lote?: number;
  lote?: number;
  no_dia?: number;
  limite_dia?: number;
}

export type ResultadoEnvio =
  | { tipo: "enviado"; enviadoEm: string; fila?: InfoFila }
  // confirmadoEm: lembrete recusado porque a pessoa já confirmou presença
  | { tipo: "ja_enviado"; enviadoEm?: string; confirmadoEm?: string }
  | { tipo: "aguarde"; motivo: MotivoEspera; liberaEm: string; agora: string; fila?: InfoFila }
  // pulado: o contato ficou marcado como pulado (fora da fila, "não enviado")
  | { tipo: "falhou"; detalhe: string; bloqueio: boolean; invalido?: boolean; pulado?: boolean }
  | { tipo: "parar"; detalhe: string }
  | { tipo: "rede" };

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Converte a resposta de /api/convite/enviar ou /api/disparos/enviar. */
export function resultadoDe(json: any): ResultadoEnvio {
  if (json?.ok) return { tipo: "enviado", enviadoEm: json.enviado_em, fila: json.fila };
  switch (json?.erro) {
    case "ja_enviado":
      return { tipo: "ja_enviado", enviadoEm: json.enviado_em || undefined };
    case "ja_confirmou":
      return { tipo: "ja_enviado", confirmadoEm: json.confirmado_em || new Date().toISOString() };
    case "convite_nao_enviado":
      return { tipo: "falhou", detalhe: "o convite ainda não foi enviado", bloqueio: false };
    case "aguarde":
      return { tipo: "aguarde", motivo: json.motivo, liberaEm: json.libera_em, agora: json.agora, fila: json.fila };
    case "uazapi_falhou":
      if (json.canal) {
        return { tipo: "parar", detalhe: `O Uazapi não está conectado ao WhatsApp (${json.detalhe || "sem detalhe"}). Confira a instância e clique em Continuar.` };
      }
      return { tipo: "falhou", detalhe: json.detalhe || "erro no Uazapi", bloqueio: Boolean(json.bloqueio), invalido: Boolean(json.invalido), pulado: Boolean(json.pulado) };
    case "sem_whatsapp":
      return { tipo: "falhou", detalhe: "sem WhatsApp", bloqueio: false };
    case "contato_nao_encontrado":
    case "convidado_nao_encontrado":
      return { tipo: "falhou", detalhe: "não está mais na lista", bloqueio: false };
    case "pedido_invalido":
      return { tipo: "falhou", detalhe: "mensagem vazia ou longa demais", bloqueio: false };
    case "uazapi_nao_configurado":
      return { tipo: "parar", detalhe: "Configure o Uazapi primeiro." };
    case "senha_incorreta":
    case "nao_autorizado":
      return { tipo: "parar", detalhe: "Sessão expirada. Entre de novo." };
    case "fila_indisponivel":
      return { tipo: "falhou", detalhe: "a trava da fila não respondeu", bloqueio: false };
    case "erro_interno":
      return { tipo: "falhou", detalhe: `erro no servidor (${json.detalhe || "sem detalhe"})`, bloqueio: false };
    default:
      // Resposta que não é do site (queda, tempo esgotado no servidor, etc.): falha só deste contato
      return { tipo: "falhou", detalhe: `erro no servidor${json?._http ? ` (HTTP ${json._http})` : ""}`, bloqueio: false };
  }
}

/** POST JSON; erro de rede vira { tipo: "rede" } em quem chamar resultadoDe. */
export async function postar(caminho: string, corpo: Record<string, unknown>): Promise<any> {
  const r = await fetch(caminho, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const json = await r.json().catch(() => null);
  return json && typeof json === "object" ? json : { _http: r.status };
}

export const TEXTO_MOTIVO: Record<MotivoEspera, string> = {
  intervalo: "intervalo entre mensagens",
  pausa: "pausa do lote",
  fora_do_horario: "fora do horário de envio",
  limite_do_dia: "limite do dia atingido",
};

/** Texto curto para mostrar na linha do contato depois de um envio manual. */
export function textoDoResultado(r: ResultadoEnvio): { texto: string; erro?: boolean } {
  switch (r.tipo) {
    case "enviado":
      return { texto: "Enviado pelo Uazapi" };
    case "ja_enviado":
      return { texto: r.confirmadoEm ? "Já confirmou presença: lembrete não enviado." : "Já estava enviado (não mandou de novo)." };
    case "aguarde": {
      const espera = Date.parse(r.liberaEm) - Date.parse(r.agora);
      return { texto: `Trava de segurança (${TEXTO_MOTIVO[r.motivo] || "aguarde"}): libera em ${contagem(espera)}`, erro: true };
    }
    case "falhou":
      return { texto: r.pulado ? `Pulado: ${r.detalhe}` : `Não enviou: ${r.detalhe}`, erro: true };
    case "parar":
      return { texto: r.detalhe, erro: true };
    case "rede":
      return { texto: "Não enviou. Confira a internet e tente de novo.", erro: true };
  }
}
