"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { EVENTO } from "../evento";
import { formatarZap, limparTexto, mascaraZap, normalizarZap, primeiroNome, soDigitos, supabaseConfigurado } from "../util";
import { Logo } from "../visual";
import Disparador from "@/components/disparos/Disparador";
import { formatoZap, postar, quando, resultadoDe, textoDoResultado, type ResultadoEnvio } from "@/components/disparos/mensagem";
import l from "../lista/lista.module.css";
import s from "./envio.module.css";

// Mesma senha (e mesma sessão) da lista de confirmações
const CHAVE_SENHA = "markup_lista_senha";
const CHAVE_MODELOS = "markup_envio_modelos_v3";
const CHAVE_LEMBRETES = "markup_envio_lembretes_v1";

// Sem data, hora e local de propósito: o corretor abre o convite para ver os detalhes.
// Três modelos que se alternam pela posição na lista (1º → Modelo 1, 2º → Modelo 2, 3º → Modelo 3,
// 4º → Modelo 1…): textos diferentes reduzem o risco de o WhatsApp tratar os envios como spam.
// *texto* sai em negrito no WhatsApp.
const MODELOS_PADRAO = [
  `Olá, {nome}! Tudo bem? 😊

Sua parceria, sua dedicação e a confiança que você teve na Markup fizeram este ano especial. E a gente quer te agradecer pessoalmente.

Você é nosso convidado na *Premiação de fim de ano Markup*. Preparamos um convite especial pra você, com todos os detalhes.

O convite é pessoal, é individual e intransferível. Abra pelo link e confirme sua presença.
{link}`,
  `{nome}, tudo certo por aí?

Esse ano não teria sido o mesmo sem você. Por isso, a Markup quer te receber na *Premiação de fim de ano*. Seu convite já está pronto, com todos os detalhes.

O convite é pessoal, é individual e intransferível. Abra pelo link e confirme sua presença.
👉 {link}`,
  `Oi, {nome}! ✨

Fechar o ano sem celebrar com você não faria sentido. Por isso, separamos um lugar especial pra você na *Premiação de fim de ano Markup*, pra comemorar tudo o que construímos juntos.

O convite é pessoal, é individual e intransferível. Abra pelo link e confirme sua presença.
{link}`,
];

// Lembrete para quem recebeu o convite e ainda não confirmou. Dois modelos que se alternam pela posição.
const LEMBRETES_PADRAO = [
  `Oi, {nome}! Tudo bem? 😊

Passando pra lembrar do seu convite para a *Premiação de fim de ano Markup*. Ainda não recebemos a sua confirmação.

Leva só um minutinho: abra o link e confirme sua presença.
{link}`,
  `{nome}, sua presença na *Premiação de fim de ano Markup* é muito importante pra gente! ✨

Vi que você ainda não confirmou. Confirma por aqui? É rapidinho.
👉 {link}`,
];

// Espera mínima depois do convite antes do lembrete entrar na fila automática
const ESPERAS = [
  { horas: 0, rotulo: "a qualquer momento" },
  { horas: 12, rotulo: "há 12 horas ou mais" },
  { horas: 24, rotulo: "há 1 dia ou mais" },
  { horas: 48, rotulo: "há 2 dias ou mais" },
];

const MSG = {
  senha: "Senha incorreta.",
  config: "Preencha o Supabase na configuração.",
  falha: "Não consegui carregar a lista. Tente de novo.",
};

interface Convidado {
  codigo: string;
  nome: string;
  whatsapp: string | null; // só dígitos, sem 55
  enviado_em: string | null;
  confirmado_em: string | null;
  pulado?: boolean; // fica fora do disparo automático (continua "não enviado")
  pulado_motivo?: string | null;
  lembrete_em?: string | null; // lembrete de confirmação enviado
}
type Filtro = "todos" | "sem" | "enviar" | "enviados" | "sem_confirmar" | "confirmados" | "pulados";

const FILTROS: { id: Filtro; rotulo: string; teste: (c: Convidado) => boolean }[] = [
  { id: "todos", rotulo: "Todos", teste: () => true },
  { id: "sem", rotulo: "Sem WhatsApp", teste: (c) => !c.whatsapp },
  { id: "enviar", rotulo: "A enviar", teste: (c) => !!c.whatsapp && !c.enviado_em && !c.pulado },
  { id: "enviados", rotulo: "Enviados", teste: (c) => !!c.enviado_em },
  { id: "sem_confirmar", rotulo: "Sem confirmar", teste: (c) => !!c.enviado_em && !c.confirmado_em },
  { id: "confirmados", rotulo: "Confirmados", teste: (c) => !!c.confirmado_em },
  { id: "pulados", rotulo: "Pulados", teste: (c) => !!c.pulado && !c.enviado_em },
];

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
async function rpc(funcao: string, args: Record<string, unknown>): Promise<any> {
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  const { data, error } = await (createClient() as any).rpc(funcao, { ...args, p_evento: EVENTO.evento_id });
  if (error) throw new Error(String(error.message || "erro"));
  return data;
}

function dadosDePrevia(): Convidado[] {
  const agora = Date.now();
  return [
    { codigo: "EWVVBF", nome: "Max Torres", whatsapp: "82999887766", enviado_em: null, confirmado_em: null },
    { codigo: "TJPR6W", nome: "Falcão", whatsapp: null, enviado_em: null, confirmado_em: null },
    { codigo: "NWDVPH", nome: "Sammy Rocha", whatsapp: "82988776655", enviado_em: new Date(agora - 86400_000).toISOString(), confirmado_em: new Date(agora - 3 * 3600_000).toISOString() },
    { codigo: "KQ7RMA", nome: "Bia Lima", whatsapp: "82977665544", enviado_em: new Date(agora - 2 * 86400_000).toISOString(), confirmado_em: null },
    { codigo: "HX4TZC", nome: "Caio Nunes", whatsapp: "82966554433", enviado_em: new Date(agora - 2 * 3600_000).toISOString(), confirmado_em: null },
  ];
}

export default function EnvioConvites({ previa }: { previa: boolean }) {
  const [senha, setSenha] = useState("");
  const [convidados, setConvidados] = useState<Convidado[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [modelos, setModelos] = useState<string[]>(MODELOS_PADRAO);
  const [modeloAberto, setModeloAberto] = useState(0);
  const [lembretes, setLembretes] = useState<string[]>(LEMBRETES_PADRAO);
  const [lembreteAberto, setLembreteAberto] = useState(0);
  const [esperaHoras, setEsperaHoras] = useState(24);
  const [agoraMs, setAgoraMs] = useState(() => Date.now());
  const [rascunho, setRascunho] = useState<Record<string, { nome: string; whatsapp: string }>>({});
  const [situacao, setSituacao] = useState<Record<string, { texto: string; erro?: boolean }>>({});
  const [copiado, setCopiado] = useState("");
  const [uazapiOk, setUazapiOk] = useState(false);
  const [enviando, setEnviando] = useState<Record<string, boolean>>({});
  const [novo, setNovo] = useState({ nome: "", whatsapp: "" });
  const [msgNovo, setMsgNovo] = useState<{ texto: string; erro?: boolean } | null>(null);

  function sairPorSenha() {
    try {
      sessionStorage.removeItem(CHAVE_SENHA);
    } catch {}
    setConvidados(null);
    setErro(MSG.senha);
  }

  function preencherRascunhos(lista: Convidado[]) {
    setRascunho(Object.fromEntries(lista.map((c) => [c.codigo, { nome: c.nome, whatsapp: formatarZap(c.whatsapp || "") }])));
  }

  async function carregar(comSenha: string) {
    setCarregando(true);
    setErro("");
    try {
      if (previa) {
        const lista = dadosDePrevia();
        setConvidados(lista);
        preencherRascunhos(lista);
        return;
      }
      if (!supabaseConfigurado) {
        setErro(MSG.config);
        return;
      }
      const lista = ((await rpc("listar_convidados", { p_senha: comSenha })) || []) as Convidado[];
      try {
        sessionStorage.setItem(CHAVE_SENHA, comSenha);
      } catch {}
      setConvidados(lista);
      preencherRascunhos(lista);
    } catch (e) {
      if (String((e as Error).message).includes("senha_incorreta")) sairPorSenha();
      else setErro(MSG.falha);
    } finally {
      setCarregando(false);
    }
  }

  // Prévia: dados de teste. Senão, reaproveita a senha desta aba (a mesma da lista).
  useEffect(() => {
    try {
      const salvos = JSON.parse(localStorage.getItem(CHAVE_MODELOS) || "null");
      if (Array.isArray(salvos) && salvos.length === MODELOS_PADRAO.length && salvos.every((t) => typeof t === "string")) setModelos(salvos);
      const lems = JSON.parse(localStorage.getItem(CHAVE_LEMBRETES) || "null");
      if (Array.isArray(lems) && lems.length === LEMBRETES_PADRAO.length && lems.every((t) => typeof t === "string")) setLembretes(lems);
    } catch {}
    if (previa) {
      carregar("");
      return;
    }
    try {
      const salva = sessionStorage.getItem(CHAVE_SENHA);
      if (salva) {
        setSenha(salva);
        carregar(salva);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Relógio da espera do lembrete (quem passa a ter 1 dia de convite entra na fila sozinho)
  useEffect(() => {
    const id = setInterval(() => setAgoraMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  function mudarLembrete(i: number, texto: string) {
    setLembretes((atuais) => {
      const novos = atuais.map((t, j) => (j === i ? texto : t));
      try {
        localStorage.setItem(CHAVE_LEMBRETES, JSON.stringify(novos));
      } catch {}
      return novos;
    });
  }

  function mudarModelo(i: number, texto: string) {
    setModelos((atuais) => {
      const novos = atuais.map((t, j) => (j === i ? texto : t));
      try {
        localStorage.setItem(CHAVE_MODELOS, JSON.stringify(novos));
      } catch {}
      return novos;
    });
  }

  const linkDe = (c: Convidado) => `${window.location.origin}/convite/${c.codigo}`;
  // Modelo de cada convidado: alterna pela posição na lista (não muda com filtro ou busca)
  const modeloDe = (c: Convidado) => Math.max(0, (convidados || []).findIndex((x) => x.codigo === c.codigo)) % MODELOS_PADRAO.length;
  const preencher = (texto: string, c: Convidado) =>
    texto.replaceAll("{nome_completo}", c.nome).replaceAll("{nome}", primeiroNome(c.nome)).replaceAll("{link}", linkDe(c));
  const mensagemDe = (c: Convidado) => preencher(modelos[modeloDe(c)], c);
  const lembreteDe = (c: Convidado) => Math.max(0, (convidados || []).findIndex((x) => x.codigo === c.codigo)) % LEMBRETES_PADRAO.length;
  const mensagemLembreteDe = (c: Convidado) => preencher(lembretes[lembreteDe(c)], c);

  async function copiar(texto: string, chave: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(chave);
      setTimeout(() => setCopiado((atual) => (atual === chave ? "" : atual)), 2000);
    } catch {
      window.prompt("Copie o texto:", texto);
    }
  }

  async function api(caminho: string, corpo: Record<string, unknown>) {
    const json = await postar(caminho, { senha, ...corpo });
    if (json?.erro === "senha_incorreta") sairPorSenha();
    return json;
  }

  // Canal (Uazapi + travas). Na prévia, simulado.
  async function chamarCanal(corpo: Record<string, unknown>) {
    if (previa) {
      return {
        ok: true,
        configurado: true,
        servidor: "https://exemplo.uazapi.com",
        token: "••••abcd",
        regras: { intervalo_min: 20, intervalo_max: 40, lote: 10, pausa_min: 20, pausa_max: 30, limite_dia: 100, hora_inicio: 8, hora_fim: 20, ...((corpo.regras as object) || {}) },
        situacao: { ok: true, motivo: "livre", agora: new Date().toISOString(), no_dia: 0, limite_dia: 100, no_lote: 0, lote: 10 },
      };
    }
    return api("/api/convite/uazapi", corpo);
  }

  /** Envia um convite (fila automática ou botão da linha). */
  async function enviarUm(c: Convidado, reenviar: boolean): Promise<ResultadoEnvio> {
    let r: ResultadoEnvio;
    if (previa) {
      await new Promise((ok) => setTimeout(ok, 600));
      const agora = new Date();
      r = { tipo: "enviado", enviadoEm: agora.toISOString(), fila: { agora: agora.toISOString(), proximo_em: new Date(agora.getTime() + 5000).toISOString(), pausa: false } };
    } else {
      try {
        r = resultadoDe(await api("/api/convite/enviar", { codigo: c.codigo, mensagem: mensagemDe(c), reenviar }));
      } catch {
        r = { tipo: "rede" };
      }
    }
    const marcar = (em: string) => setConvidados((lista) => (lista ? lista.map((x) => (x.codigo === c.codigo ? { ...x, enviado_em: em } : x)) : lista));
    if (r.tipo === "enviado") marcar(r.enviadoEm);
    if (r.tipo === "ja_enviado" && r.enviadoEm) marcar(r.enviadoEm);
    if (r.tipo === "falhou" && !r.bloqueio) {
      // Erro deste contato: fica pulado ("não enviado") com o motivo, e a fila segue.
      // Quando o servidor não chegou a marcar (resposta quebrada, erro interno), marca daqui.
      if (!r.pulado && !previa) {
        const json = await api("/api/convite/pular", { codigo: c.codigo, pulado: true, motivo: r.detalhe }).catch(() => null);
        if (json?.ok) r = { ...r, pulado: true };
      }
      if (r.pulado) {
        const motivo = r.detalhe;
        setConvidados((lista) => (lista ? lista.map((x) => (x.codigo === c.codigo ? { ...x, pulado: true, pulado_motivo: motivo } : x)) : lista));
      }
    }
    setSituacao((st) => ({ ...st, [c.codigo]: textoDoResultado(r) }));
    return r;
  }

  /** Envia o lembrete de confirmação (fila do lembrete ou botão da linha). */
  async function lembrarUm(c: Convidado, reenviar: boolean): Promise<ResultadoEnvio> {
    let r: ResultadoEnvio;
    if (previa) {
      await new Promise((ok) => setTimeout(ok, 600));
      const agora = new Date();
      r = { tipo: "enviado", enviadoEm: agora.toISOString(), fila: { agora: agora.toISOString(), proximo_em: new Date(agora.getTime() + 5000).toISOString(), pausa: false } };
    } else {
      try {
        r = resultadoDe(await api("/api/convite/lembrete", { codigo: c.codigo, mensagem: mensagemLembreteDe(c), reenviar }));
      } catch {
        r = { tipo: "rede" };
      }
    }
    const atualizar = (mudar: Partial<Convidado>) =>
      setConvidados((lista) => (lista ? lista.map((x) => (x.codigo === c.codigo ? { ...x, ...mudar } : x)) : lista));
    if (r.tipo === "enviado") atualizar({ lembrete_em: r.enviadoEm });
    if (r.tipo === "ja_enviado" && r.confirmadoEm) atualizar({ confirmado_em: r.confirmadoEm });
    if (r.tipo === "ja_enviado" && r.enviadoEm) atualizar({ lembrete_em: r.enviadoEm });
    const t = textoDoResultado(r);
    setSituacao((st) => ({ ...st, [c.codigo]: r.tipo === "enviado" ? { texto: "Lembrete enviado pelo Uazapi" } : t }));
    return r;
  }

  async function lembrar(c: Convidado) {
    if (!c.whatsapp || enviando[c.codigo]) return;
    const reenviar = Boolean(c.lembrete_em);
    if (reenviar && !window.confirm(`${c.nome} já recebeu o lembrete em ${quando(c.lembrete_em!)}. Enviar de novo?`)) return;
    setEnviando((st) => ({ ...st, [c.codigo]: true }));
    setSituacao((st) => ({ ...st, [c.codigo]: { texto: "Enviando lembrete…" } }));
    try {
      await lembrarUm(c, reenviar);
    } finally {
      setEnviando((st) => ({ ...st, [c.codigo]: false }));
    }
  }

  /** Pular (fica fora do disparo automático, continua "não enviado") ou voltar à fila. */
  async function pular(c: Convidado, pulado: boolean) {
    const json = previa ? { ok: true } : await api("/api/convite/pular", { codigo: c.codigo, pulado }).catch(() => null);
    if (!json?.ok) {
      setSituacao((st) => ({ ...st, [c.codigo]: { texto: "Não consegui salvar. Tente de novo.", erro: true } }));
      return;
    }
    setConvidados((lista) =>
      lista ? lista.map((x) => (x.codigo === c.codigo ? { ...x, pulado, pulado_motivo: pulado ? "Pulado manualmente" : null } : x)) : lista
    );
    setSituacao((st) => ({ ...st, [c.codigo]: { texto: pulado ? "Pulado: fica fora do disparo" : "De volta à fila" } }));
  }

  /** Confirmou com outro número: liga a confirmação (achada pelo número usado nela) a este convidado. */
  async function vincular(c: Convidado) {
    const digitado = window.prompt(
      `${c.nome} confirmou com outro número?\nDigite o WhatsApp que aparece na confirmação (veja em /convite/lista):`
    );
    if (digitado === null) return;
    const zap = normalizarZap(soDigitos(digitado));
    if (!/^[0-9]{10,11}$/.test(zap)) {
      setSituacao((st) => ({ ...st, [c.codigo]: { texto: "Número inválido. Use DDD + número.", erro: true } }));
      return;
    }
    try {
      const r = previa
        ? { nome: c.nome, confirmado_em: new Date().toISOString() }
        : ((await rpc("vincular_confirmacao", { p_senha: senha, p_codigo: c.codigo, p_whatsapp: zap })) as { nome: string; confirmado_em: string });
      setConvidados((lista) => (lista ? lista.map((x) => (x.codigo === c.codigo ? { ...x, confirmado_em: r.confirmado_em } : x)) : lista));
      setSituacao((st) => ({ ...st, [c.codigo]: { texto: `Ligado à confirmação de ${r.nome}` } }));
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      const texto = m.includes("confirmacao_nao_encontrada")
        ? "Nenhuma confirmação com esse número. Confira na lista de confirmações."
        : m.includes("could not find the function")
          ? "Falta rodar a migration 024 no Supabase."
          : "Não consegui ligar. Tente de novo.";
      setSituacao((st) => ({ ...st, [c.codigo]: { texto, erro: true } }));
    }
  }

  /** Marcar como enviado à mão (mandou fora do disparo) ou desmarcar. Não manda mensagem. */
  async function marcarEnviado(c: Convidado, enviado: boolean) {
    const pergunta = enviado
      ? `Marcar ${c.nome} como enviado? Não manda mensagem: só tira da fila do disparo.`
      : `Desmarcar o envio de ${c.nome}? Volta a ser "não enviado" e entra de novo na fila do disparo.`;
    if (!window.confirm(pergunta)) return;
    const json = previa
      ? { ok: true, enviado_em: enviado ? new Date().toISOString() : null }
      : await api("/api/convite/marcar", { codigo: c.codigo, enviado }).catch(() => null);
    if (!json?.ok) {
      setSituacao((st) => ({ ...st, [c.codigo]: { texto: "Não consegui salvar. Tente de novo.", erro: true } }));
      return;
    }
    setConvidados((lista) =>
      lista
        ? lista.map((x) =>
            x.codigo === c.codigo ? { ...x, enviado_em: json.enviado_em, ...(enviado ? { pulado: false, pulado_motivo: null } : {}) } : x
          )
        : lista
    );
    setSituacao((st) => ({ ...st, [c.codigo]: { texto: enviado ? "Marcado como enviado (manual)" : "Envio desmarcado: de volta à fila" } }));
  }

  async function enviar(c: Convidado) {
    if (!c.whatsapp || enviando[c.codigo]) return;
    // Já enviado: só manda de novo com confirmação explícita
    const reenviar = Boolean(c.enviado_em);
    if (reenviar && !window.confirm(`${c.nome} já recebeu o convite em ${quando(c.enviado_em!)}. Enviar de novo?`)) return;
    setEnviando((st) => ({ ...st, [c.codigo]: true }));
    setSituacao((st) => ({ ...st, [c.codigo]: { texto: "Enviando…" } }));
    try {
      await enviarUm(c, reenviar);
    } finally {
      setEnviando((st) => ({ ...st, [c.codigo]: false }));
    }
  }

  async function salvarLinha(c: Convidado) {
    const r = rascunho[c.codigo];
    if (!r) return;
    const nome = limparTexto(r.nome);
    const zap = normalizarZap(soDigitos(r.whatsapp));
    if (nome === c.nome && zap === (c.whatsapp || "")) return;
    if (nome.length < 2) {
      setSituacao((st) => ({ ...st, [c.codigo]: { texto: "Escreva o nome.", erro: true } }));
      return;
    }
    if (zap && zap.length !== 10 && zap.length !== 11) {
      setSituacao((st) => ({ ...st, [c.codigo]: { texto: "WhatsApp: DDD + número.", erro: true } }));
      return;
    }
    setSituacao((st) => ({ ...st, [c.codigo]: { texto: "Salvando…" } }));
    try {
      if (!previa) await rpc("salvar_convidado", { p_senha: senha, p_codigo: c.codigo, p_nome: nome, p_whatsapp: zap });
      setConvidados((lista) => (lista ? lista.map((x) => (x.codigo === c.codigo ? { ...x, nome, whatsapp: zap || null } : x)) : lista));
      setRascunho((rs) => ({ ...rs, [c.codigo]: { nome, whatsapp: formatarZap(zap) } }));
      setSituacao((st) => ({ ...st, [c.codigo]: { texto: "Salvo" } }));
      // Número trocado de quem estava pulado: volta para a fila
      if (c.pulado && !c.enviado_em && zap && zap !== (c.whatsapp || "")) await pular({ ...c, whatsapp: zap }, false);
    } catch (e) {
      const m = String((e as Error).message);
      if (m.includes("senha_incorreta")) return sairPorSenha();
      const texto = m.includes("whatsapp_invalido") ? "WhatsApp: DDD + número." : m.includes("nome_invalido") ? "Escreva o nome." : "Não consegui salvar. Tente de novo.";
      setSituacao((st) => ({ ...st, [c.codigo]: { texto, erro: true } }));
    }
  }

  async function adicionar(e: FormEvent) {
    e.preventDefault();
    const nome = limparTexto(novo.nome);
    const zap = normalizarZap(soDigitos(novo.whatsapp));
    if (nome.length < 2) return setMsgNovo({ texto: "Escreva o nome.", erro: true });
    if (zap && zap.length !== 10 && zap.length !== 11) return setMsgNovo({ texto: "WhatsApp: DDD + número.", erro: true });
    setMsgNovo({ texto: "Adicionando…" });
    try {
      const codigo = previa
        ? Math.random().toString(36).slice(2, 8).toUpperCase().replace(/[01IOL]/g, "X")
        : ((await rpc("salvar_convidado", { p_senha: senha, p_codigo: null, p_nome: nome, p_whatsapp: zap })) as { codigo: string }).codigo;
      const c: Convidado = { codigo, nome, whatsapp: zap || null, enviado_em: null, confirmado_em: null };
      setConvidados((lista) => [...(lista || []), c]);
      setRascunho((rs) => ({ ...rs, [codigo]: { nome, whatsapp: formatarZap(zap) } }));
      setNovo({ nome: "", whatsapp: "" });
      setMsgNovo({ texto: `${nome} entrou na lista (código ${codigo}).` });
    } catch (err) {
      const m = String((err as Error).message);
      if (m.includes("senha_incorreta")) return sairPorSenha();
      setMsgNovo({ texto: "Não consegui adicionar. Tente de novo.", erro: true });
    }
  }

  async function remover(c: Convidado) {
    if (!window.confirm(`Tirar ${c.nome} da lista? O link dele deixa de abrir com o nome.`)) return;
    try {
      if (!previa) await rpc("remover_convidado", { p_senha: senha, p_codigo: c.codigo });
      setConvidados((lista) => (lista ? lista.filter((x) => x.codigo !== c.codigo) : lista));
    } catch (e) {
      if (String((e as Error).message).includes("senha_incorreta")) return sairPorSenha();
      setSituacao((st) => ({ ...st, [c.codigo]: { texto: "Não consegui remover. Tente de novo.", erro: true } }));
    }
  }

  function sair() {
    try {
      sessionStorage.removeItem(CHAVE_SENHA);
    } catch {}
    setSenha("");
    setConvidados(null);
    setErro("");
  }

  const contagem = useMemo(
    () => Object.fromEntries(FILTROS.map((f) => [f.id, (convidados || []).filter(f.teste).length])) as Record<Filtro, number>,
    [convidados]
  );

  // Fila automática: quem tem WhatsApp, não foi pulado e ainda não recebeu, na ordem da lista
  const pendentes = useMemo(
    () => (convidados || []).filter((c) => c.whatsapp && !c.enviado_em && !c.pulado).map((c) => ({ id: c.codigo, nome: c.nome })),
    [convidados]
  );
  const totalFila = useMemo(() => (convidados || []).filter((c) => c.whatsapp && (c.enviado_em || !c.pulado)).length, [convidados]);
  const totalPulados = (convidados || []).filter((c) => c.whatsapp && !c.enviado_em && c.pulado).length;

  // Fila do lembrete: recebeu o convite (há o tempo escolhido), não confirmou e ainda não foi lembrado
  const pendentesLembrete = useMemo(
    () =>
      (convidados || [])
        .filter(
          (c) =>
            c.whatsapp &&
            c.enviado_em &&
            !c.confirmado_em &&
            !c.lembrete_em &&
            agoraMs - Date.parse(c.enviado_em) >= esperaHoras * 3600_000
        )
        .map((c) => ({ id: c.codigo, nome: c.nome })),
    [convidados, agoraMs, esperaHoras]
  );
  const lembretesEnviados = (convidados || []).filter((c) => c.lembrete_em).length;
  const aguardandoEspera = (convidados || []).filter(
    (c) => c.whatsapp && c.enviado_em && !c.confirmado_em && !c.lembrete_em && agoraMs - Date.parse(c.enviado_em) < esperaHoras * 3600_000
  ).length;

  const visiveis = useMemo(() => {
    if (!convidados) return [];
    const teste = FILTROS.find((f) => f.id === filtro)!.teste;
    const q = semAcento(busca.trim());
    const qd = soDigitos(busca);
    return convidados.filter(
      (c) =>
        teste(c) &&
        (!q || semAcento(c.nome).includes(q) || c.codigo.toLowerCase().includes(q) || (qd.length > 0 && (c.whatsapp || "").includes(qd)))
    );
  }, [convidados, filtro, busca]);

  return (
    <div className={l.raiz}>
      <header className={l.topo}>
        <Logo largura={96} />
        <div className={l.topoTexto}>
          <div className={l.topoTitulo}>Premiação de fim de ano</div>
          <div className={l.topoSub}>Envio dos convites</div>
        </div>
      </header>

      {convidados === null ? (
        <div className={l.entrada}>
          <form
            className={l.cartaoEntrada}
            onSubmit={(e) => {
              e.preventDefault();
              if (senha && !carregando) carregar(senha);
            }}
          >
            <span style={{ display: "flex", justifyContent: "center" }}>
              <Logo largura={140} />
            </span>
            <h1 className={l.titulo}>Envio dos convites</h1>
            <p className={l.texto}>Área interna. Digite a senha da lista.</p>
            <input
              className={l.input}
              type="password"
              autoComplete="current-password"
              aria-label="Senha da lista"
              placeholder="Senha"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
            <button type="submit" className={`${l.botaoPreto} ${l.botaoLargo}`} disabled={carregando}>
              {carregando ? "Carregando…" : "Entrar"}
            </button>
            {erro && (
              <p className={l.erro} role="alert">
                {erro}
              </p>
            )}
          </form>
        </div>
      ) : (
        <main className={`${l.painel} ${s.painelLargo}`}>
          <div className={l.resumo}>
            <div className={s.numeros}>
              <div className={s.numero}>
                <div className={s.numeroValor}>{contagem.todos}</div>
                <div className={s.numeroRotulo}>Convidados</div>
              </div>
              <div className={s.numero}>
                <div className={s.numeroValor}>{contagem.todos - contagem.sem}</div>
                <div className={s.numeroRotulo}>Com WhatsApp</div>
              </div>
              <div className={s.numero}>
                <div className={s.numeroValor}>{contagem.enviados}</div>
                <div className={s.numeroRotulo}>Enviados</div>
              </div>
              <div className={s.numero}>
                <div className={s.numeroValor} style={{ color: "#1a7a43" }}>
                  {contagem.confirmados}
                </div>
                <div className={s.numeroRotulo}>Confirmados</div>
              </div>
            </div>
            <div className={l.botoes}>
              <button type="button" className={l.botaoClaro} onClick={() => carregar(senha)} disabled={carregando}>
                {carregando ? "Atualizando…" : "Atualizar"}
              </button>
              <button type="button" className={l.botaoPreto} onClick={sair}>
                Sair
              </button>
            </div>
          </div>

          {erro && (
            <p className={l.erro} role="alert" style={{ margin: "0 0 14px" }}>
              {erro}
            </p>
          )}

          <Disparador
            tema="claro"
            chave={EVENTO.evento_id}
            chamarCanal={chamarCanal}
            pendentes={pendentes}
            total={totalFila}
            pulados={totalPulados}
            enviados={contagem.enviados}
            enviar={(codigo) => {
              const c = convidados.find((x) => x.codigo === codigo);
              return c ? enviarUm(c, false) : Promise.resolve({ tipo: "ja_enviado" } as ResultadoEnvio);
            }}
            onCanal={setUazapiOk}
          />

          <section className={s.caixa}>
            <h2 className={s.caixaTitulo}>Mensagens do WhatsApp</h2>
            <p className={s.dica} style={{ margin: "0 0 12px" }}>
              Os três modelos se alternam na lista: o 1º corretor recebe o Modelo 1, o 2º o Modelo 2, o 3º o Modelo 3, e assim por diante. Textos
              diferentes reduzem o risco de bloqueio do número.
            </p>
            <div className={s.filtros}>
              {modelos.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  className={`${s.filtro} ${modeloAberto === i ? s.filtroAtivo : ""}`}
                  onClick={() => setModeloAberto(i)}
                >
                  Modelo {i + 1}
                </button>
              ))}
            </div>
            {(() => {
              const exemplo =
                convidados.find((c) => modeloDe(c) === modeloAberto) ||
                ({ codigo: "EWVVBF", nome: "Max Torres", whatsapp: null, enviado_em: null, confirmado_em: null } as Convidado);
              return (
                <div className={s.modeloGrade}>
                  <div>
                    <textarea
                      className={s.mensagem}
                      value={modelos[modeloAberto]}
                      onChange={(e) => mudarModelo(modeloAberto, e.target.value)}
                      aria-label={`Texto do Modelo ${modeloAberto + 1}`}
                    />
                    <p className={s.dica}>
                      Use <b>{"{nome}"}</b> (primeiro nome), <b>{"{nome_completo}"}</b> e <b>{"{link}"}</b> (link pessoal). <b>*texto*</b> sai em
                      negrito. Os textos ficam salvos neste navegador.{" "}
                      {modelos[modeloAberto] !== MODELOS_PADRAO[modeloAberto] && (
                        <button
                          type="button"
                          className={s.botaoPequeno}
                          style={{ height: 26 }}
                          onClick={() => mudarModelo(modeloAberto, MODELOS_PADRAO[modeloAberto])}
                        >
                          Voltar ao texto padrão
                        </button>
                      )}
                    </p>
                  </div>
                  <div className={s.previaZap} aria-label="Prévia da mensagem">
                    <div className={s.previaRotulo}>Prévia para {exemplo.nome}</div>
                    <div className={s.balao}>{formatoZap(preencher(modelos[modeloAberto], exemplo))}</div>
                  </div>
                </div>
              );
            })()}
          </section>

          <section className={s.caixa}>
            <h2 className={s.caixaTitulo}>Lembrete de confirmação</h2>
            <p className={s.dica} style={{ margin: "0 0 12px" }}>
              Segunda mensagem para quem já recebeu o convite e ainda não confirmou. Quem confirma sai da fila sozinho, inclusive no meio do disparo.
              Os dois modelos se alternam na lista. Cada pessoa recebe um lembrete só (para mandar de novo, use o botão da linha).
            </p>
            <div className={s.filtros}>
              {lembretes.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  className={`${s.filtro} ${lembreteAberto === i ? s.filtroAtivo : ""}`}
                  onClick={() => setLembreteAberto(i)}
                >
                  Lembrete {i + 1}
                </button>
              ))}
            </div>
            {(() => {
              const exemplo =
                convidados.find((c) => lembreteDe(c) === lembreteAberto) ||
                ({ codigo: "EWVVBF", nome: "Max Torres", whatsapp: null, enviado_em: null, confirmado_em: null } as Convidado);
              return (
                <div className={s.modeloGrade}>
                  <div>
                    <textarea
                      className={s.mensagem}
                      value={lembretes[lembreteAberto]}
                      onChange={(e) => mudarLembrete(lembreteAberto, e.target.value)}
                      aria-label={`Texto do Lembrete ${lembreteAberto + 1}`}
                    />
                    <p className={s.dica}>
                      Mesmos campos: <b>{"{nome}"}</b>, <b>{"{nome_completo}"}</b> e <b>{"{link}"}</b>. Os textos ficam salvos neste navegador.{" "}
                      {lembretes[lembreteAberto] !== LEMBRETES_PADRAO[lembreteAberto] && (
                        <button
                          type="button"
                          className={s.botaoPequeno}
                          style={{ height: 26 }}
                          onClick={() => mudarLembrete(lembreteAberto, LEMBRETES_PADRAO[lembreteAberto])}
                        >
                          Voltar ao texto padrão
                        </button>
                      )}
                    </p>
                  </div>
                  <div className={s.previaZap} aria-label="Prévia do lembrete">
                    <div className={s.previaRotulo}>Prévia para {exemplo.nome}</div>
                    <div className={s.balao}>{formatoZap(preencher(lembretes[lembreteAberto], exemplo))}</div>
                  </div>
                </div>
              );
            })()}
            <p className={s.dica} style={{ margin: "12px 0 0" }}>
              Lembrar quem recebeu o convite{" "}
              <select aria-label="Espera depois do convite" value={esperaHoras} onChange={(e) => setEsperaHoras(Number(e.target.value))}>
                {ESPERAS.map((e) => (
                  <option key={e.horas} value={e.horas}>
                    {e.rotulo}
                  </option>
                ))}
              </select>
              {aguardandoEspera > 0 && ` · ${aguardandoEspera} ainda dentro do prazo (entram na fila quando completar)`}
            </p>
          </section>

          <Disparador
            tema="claro"
            semCanal
            titulo="Lembrete automático"
            chave={`${EVENTO.evento_id}-lembrete`}
            chamarCanal={chamarCanal}
            pendentes={pendentesLembrete}
            total={lembretesEnviados + pendentesLembrete.length}
            enviados={lembretesEnviados}
            enviar={(codigo) => {
              const c = convidados.find((x) => x.codigo === codigo);
              return c ? lembrarUm(c, false) : Promise.resolve({ tipo: "ja_enviado" } as ResultadoEnvio);
            }}
            vazio="Ninguém para lembrar agora."
            ajuda="Usa o mesmo número e as mesmas travas do convite. Envia um por vez, só para quem recebeu o convite e ainda não confirmou. Tudo fica marcado no banco: se fechar a página, é só voltar e clicar em Continuar."
          />

          <section className={s.caixa}>
            <h2 className={s.caixaTitulo}>Adicionar convidado</h2>
            <form className={s.novo} onSubmit={adicionar}>
              <input
                className={l.input}
                placeholder="Nome do corretor"
                aria-label="Nome do novo convidado"
                maxLength={80}
                value={novo.nome}
                onChange={(e) => setNovo((n) => ({ ...n, nome: e.target.value }))}
              />
              <input
                className={l.input}
                type="tel"
                inputMode="numeric"
                placeholder="WhatsApp (opcional)"
                aria-label="WhatsApp do novo convidado"
                value={novo.whatsapp}
                onChange={(e) => setNovo((n) => ({ ...n, whatsapp: mascaraZap(e.target.value) }))}
              />
              <button type="submit" className={l.botaoPreto}>
                Adicionar
              </button>
            </form>
            {msgNovo && (
              <p className={s.dica} style={{ color: msgNovo.erro ? "#c4472f" : undefined }}>
                {msgNovo.texto}
              </p>
            )}
          </section>

          <div className={s.filtros}>
            {FILTROS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`${s.filtro} ${filtro === f.id ? s.filtroAtivo : ""}`}
                onClick={() => setFiltro(f.id)}
              >
                {f.rotulo} ({contagem[f.id]})
              </button>
            ))}
          </div>
          <input
            className={`${l.input} ${l.busca}`}
            type="search"
            aria-label="Buscar"
            placeholder="Buscar por nome, código ou WhatsApp"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />

          <div className={l.tabelaCaixa}>
            {convidados.length === 0 ? (
              <p className={l.vazio}>Nenhum convidado na lista.</p>
            ) : visiveis.length === 0 ? (
              <p className={l.vazio}>Ninguém neste filtro.</p>
            ) : (
              <table className={l.tabela}>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Nome</th>
                    <th>WhatsApp</th>
                    <th>Link</th>
                    <th>Situação</th>
                    <th style={{ textAlign: "right" }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((c) => {
                    const r = rascunho[c.codigo] || { nome: c.nome, whatsapp: "" };
                    const st = situacao[c.codigo];
                    const zapDigitado = normalizarZap(soDigitos(r.whatsapp));
                    const zapInvalido = zapDigitado.length > 0 && zapDigitado.length !== 10 && zapDigitado.length !== 11;
                    return (
                      <tr key={c.codigo}>
                        <td className={l.numero} data-rotulo="#">
                          {convidados.indexOf(c) + 1}
                        </td>
                        <td data-rotulo="Nome">
                          <input
                            className={`${s.campoTabela} ${s.campoNome}`}
                            aria-label={`Nome de ${c.nome}`}
                            maxLength={80}
                            value={r.nome}
                            onChange={(e) => setRascunho((rs) => ({ ...rs, [c.codigo]: { ...r, nome: e.target.value } }))}
                            onBlur={() => salvarLinha(c)}
                          />
                        </td>
                        <td data-rotulo="WhatsApp">
                          <div>
                            <input
                              className={`${s.campoTabela} ${zapInvalido ? s.campoInvalido : ""}`}
                              type="tel"
                              inputMode="numeric"
                              placeholder="(82) 9 9999-9999"
                              aria-label={`WhatsApp de ${c.nome}`}
                              value={r.whatsapp}
                              onChange={(e) => setRascunho((rs) => ({ ...rs, [c.codigo]: { ...r, whatsapp: mascaraZap(e.target.value) } }))}
                              onBlur={() => salvarLinha(c)}
                            />
                            <span className={`${s.salvo} ${st?.erro ? s.salvoErro : ""}`}>{st?.texto || ""}</span>
                          </div>
                        </td>
                        <td data-rotulo="Link">
                          <a className={s.codigo} href={`/convite/${c.codigo}?previa`} target="_blank" rel="noopener noreferrer" title="Abrir o convite (prévia, não grava nada)">
                            /convite/{c.codigo}
                          </a>
                        </td>
                        <td data-rotulo="Situação">
                          <div className={s.status}>
                            <span className={s.modeloSelo}>Modelo {modeloDe(c) + 1}</span>
                            {c.confirmado_em && <span className={`${s.selo} ${s.seloConfirmado}`}>Confirmou {quando(c.confirmado_em)}</span>}
                            {c.enviado_em ? (
                              <span className={`${s.selo} ${s.seloEnviado}`}>Enviado {quando(c.enviado_em)}</span>
                            ) : (
                              <span className={`${s.selo} ${s.seloPendente}`}>Não enviado</span>
                            )}
                            {c.lembrete_em && <span className={`${s.selo} ${s.seloLembrete}`}>Lembrete {quando(c.lembrete_em)}</span>}
                            {c.pulado && !c.enviado_em && (
                              <span className={`${s.selo} ${s.seloPulado}`} title={c.pulado_motivo || undefined}>
                                Pulado{c.pulado_motivo && c.pulado_motivo !== "Pulado manualmente" ? `: ${c.pulado_motivo}` : ""}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-rotulo="Ações">
                          <div className={s.acoes}>
                            {c.enviado_em ? (
                              <button
                                type="button"
                                className={s.botaoPequeno}
                                disabled={!!enviando[c.codigo] || !uazapiOk}
                                title="Já enviado. Clique para enviar de novo (pede confirmação)."
                                onClick={() => enviar(c)}
                              >
                                {enviando[c.codigo] ? "Enviando…" : "Enviado ✓"}
                              </button>
                            ) : null}
                            {c.enviado_em ? (
                              <button
                                type="button"
                                className={s.botaoPequeno}
                                disabled={!!enviando[c.codigo]}
                                title="Volta a ser não enviado (ex.: marcou por engano)"
                                onClick={() => marcarEnviado(c, false)}
                              >
                                Desmarcar envio
                              </button>
                            ) : c.pulado ? (
                              <button
                                type="button"
                                className={s.botaoPequeno}
                                title="Volta para o disparo automático"
                                onClick={() => pular(c, false)}
                              >
                                Voltar à fila
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className={s.botaoZap}
                                  disabled={!c.whatsapp || !uazapiOk || !!enviando[c.codigo]}
                                  title={!c.whatsapp ? "Coloque o WhatsApp primeiro" : !uazapiOk ? "Configure o Uazapi primeiro" : "Envia pelo Uazapi"}
                                  onClick={() => enviar(c)}
                                >
                                  {enviando[c.codigo] ? "Enviando…" : "Enviar"}
                                </button>
                                <button
                                  type="button"
                                  className={s.botaoPequeno}
                                  title="Tira do disparo automático. Continua na lista como não enviado."
                                  onClick={() => pular(c, true)}
                                >
                                  Pular
                                </button>
                              </>
                            )}
                            {c.enviado_em && !c.confirmado_em && (
                              <button
                                type="button"
                                className={s.botaoPequeno}
                                disabled={!c.whatsapp || !uazapiOk || !!enviando[c.codigo]}
                                title={c.lembrete_em ? "Já recebeu o lembrete. Clique para mandar de novo (pede confirmação)." : "Manda agora o lembrete de confirmação"}
                                onClick={() => lembrar(c)}
                              >
                                {enviando[c.codigo] ? "Enviando…" : c.lembrete_em ? "Lembrar de novo" : "Lembrar"}
                              </button>
                            )}
                            {!c.confirmado_em && (
                              <button
                                type="button"
                                className={s.botaoPequeno}
                                title="A pessoa confirmou usando outro número: liga a confirmação a este convite"
                                onClick={() => vincular(c)}
                              >
                                Confirmou com outro número
                              </button>
                            )}
                            {!c.enviado_em && (
                              <button
                                type="button"
                                className={s.botaoPequeno}
                                disabled={!!enviando[c.codigo]}
                                title="Já mandei por fora: marca como enviado sem mandar mensagem"
                                onClick={() => marcarEnviado(c, true)}
                              >
                                Marcar como enviado
                              </button>
                            )}
                            <button type="button" className={s.botaoPequeno} onClick={() => copiar(mensagemDe(c), `msg-${c.codigo}`)}>
                              {copiado === `msg-${c.codigo}` ? "Copiada ✓" : "Copiar mensagem"}
                            </button>
                            <button type="button" className={s.botaoPequeno} onClick={() => copiar(linkDe(c), `link-${c.codigo}`)}>
                              {copiado === `link-${c.codigo}` ? "Copiado ✓" : "Copiar link"}
                            </button>
                            <button type="button" className={`${s.botaoPequeno} ${s.botaoRemover}`} onClick={() => remover(c)}>
                              Remover
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
