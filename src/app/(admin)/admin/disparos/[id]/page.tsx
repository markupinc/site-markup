"use client";

import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Disparador from "@/components/disparos/Disparador";
import { formatoZap, postar, preencherModelo, quando, resultadoDe, textoDoResultado, type ResultadoEnvio } from "@/components/disparos/mensagem";
import { formatarZap } from "@/app/convite/util";
import s from "../disparos-admin.module.css";
import { MARCA_EXEMPLO } from "../modelos";
import { lerContatos } from "./importar";

interface Campanha {
  id: string;
  nome: string;
  modelos: string[];
  link: string | null;
  arquivada: boolean;
}
interface Contato {
  id: string;
  ordem: number;
  nome: string;
  whatsapp: string;
  link: string | null;
  enviado_em: string | null;
  erro: string | null;
  pulado?: boolean; // fora do disparo automático (continua "não enviado")
}
type Filtro = "todos" | "enviar" | "enviados" | "erro" | "pulados";
const FILTROS: { id: Filtro; rotulo: string; teste: (c: Contato) => boolean }[] = [
  { id: "todos", rotulo: "Todos", teste: () => true },
  { id: "enviar", rotulo: "A enviar", teste: (c) => !c.enviado_em && !c.pulado },
  { id: "enviados", rotulo: "Enviados", teste: (c) => !!c.enviado_em },
  { id: "erro", rotulo: "Com erro", teste: (c) => !c.enviado_em && !!c.erro },
  { id: "pulados", rotulo: "Pulados", teste: (c) => !c.enviado_em && !!c.pulado },
];
const MAX_MODELOS = 5;
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/* eslint-disable @typescript-eslint/no-explicit-any */
const db = () => createClient() as any;

export default function CampanhaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [campanha, setCampanha] = useState<Campanha | null>(null);
  const [naoAchou, setNaoAchou] = useState(false);
  const [contatos, setContatos] = useState<Contato[]>([]);
  const [rascunho, setRascunho] = useState<{ nome: string; link: string; modelos: string[] }>({ nome: "", link: "", modelos: [] });
  const [salvo, setSalvo] = useState<{ texto: string; erro?: boolean } | null>(null);
  const [aba, setAba] = useState(0);
  const [colar, setColar] = useState("");
  const [msgImport, setMsgImport] = useState<{ texto: string; erro?: boolean } | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<Record<string, { texto: string; erro?: boolean }>>({});
  const [enviando, setEnviando] = useState<Record<string, boolean>>({});
  const [uazapiOk, setUazapiOk] = useState(false);

  async function carregar() {
    const [{ data: c }, { data: ct }] = await Promise.all([
      db().from("disparo_campanhas").select("id, nome, modelos, link, arquivada").eq("id", id).maybeSingle(),
      db().from("disparo_contatos").select("*").eq("campanha_id", id).order("ordem").range(0, 9999),
    ]);
    if (!c) return setNaoAchou(true);
    const camp = { ...c, modelos: Array.isArray(c.modelos) && c.modelos.length ? c.modelos : [""] } as Campanha;
    setCampanha(camp);
    setRascunho({ nome: camp.nome, link: camp.link || "", modelos: camp.modelos });
    setContatos((ct as Contato[]) || []);
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // ------------------------------------------------------------ campanha

  async function salvarCampanha(mudar: Partial<Pick<Campanha, "nome" | "link" | "modelos">>) {
    setSalvo({ texto: "Salvando…" });
    const { error } = await db()
      .from("disparo_campanhas")
      .update({ ...mudar, atualizado_em: new Date().toISOString() })
      .eq("id", id);
    if (error) return setSalvo({ texto: "Não consegui salvar. Tente de novo.", erro: true });
    setCampanha((c) => (c ? { ...c, ...mudar } : c));
    setSalvo({ texto: "Salvo ✓" });
  }

  function salvarModelos(modelos = rascunho.modelos) {
    if (JSON.stringify(modelos) !== JSON.stringify(campanha?.modelos)) salvarCampanha({ modelos });
  }

  function addModelo() {
    if (rascunho.modelos.length >= MAX_MODELOS) return;
    const modelos = [...rascunho.modelos, ""];
    setRascunho((r) => ({ ...r, modelos }));
    setAba(modelos.length - 1);
    salvarModelos(modelos);
  }

  function tirarModelo(i: number) {
    if (rascunho.modelos.length <= 1 || !window.confirm(`Apagar o Modelo ${i + 1}?`)) return;
    const modelos = rascunho.modelos.filter((_, j) => j !== i);
    setRascunho((r) => ({ ...r, modelos }));
    setAba(0);
    salvarModelos(modelos);
  }

  async function apagarCampanha() {
    if (!campanha) return;
    const n = contatos.length;
    if (!window.confirm(`Apagar a campanha "${campanha.nome}" e os ${n} contatos dela? Não dá para desfazer.`)) return;
    await db().from("disparo_campanhas").delete().eq("id", id);
    router.push("/admin/disparos");
  }

  // ------------------------------------------------------------ mensagens

  // Modelos com texto (os vazios não entram no rodízio)
  const modelosValidos = useMemo(() => (campanha?.modelos || []).map((t, i) => ({ t, i })).filter((m) => m.t.trim()), [campanha]);
  const modeloDe = (c: Contato) => {
    if (modelosValidos.length === 0) return null;
    const pos = Math.max(0, contatos.findIndex((x) => x.id === c.id));
    return modelosValidos[pos % modelosValidos.length];
  };
  const linkDe = (c: Contato) => c.link || campanha?.link || "";
  const mensagemDe = (c: Contato) => {
    const m = modeloDe(c);
    return m ? preencherModelo(m.t, { nome: c.nome, link: linkDe(c) }) : "";
  };

  // Travas de conteúdo: não deixa disparar com texto de exemplo ou {link} sem link
  const bloqueio = useMemo(() => {
    if (!campanha) return "";
    if (modelosValidos.length === 0) return "Escreva pelo menos um modelo de mensagem.";
    const exemplo = modelosValidos.find((m) => m.t.includes(MARCA_EXEMPLO));
    if (exemplo) return `O Modelo ${exemplo.i + 1} ainda tem o texto de exemplo ("${MARCA_EXEMPLO}…"). Troque antes de disparar.`;
    if (rascunho.modelos.join("\u0000") !== campanha.modelos.join("\u0000")) return "Há mudanças nos modelos ainda não salvas.";
    if (modelosValidos.some((m) => m.t.includes("{link}")) && !campanha.link && contatos.some((c) => !c.enviado_em && !c.link)) {
      return "Os modelos usam {link}, mas a campanha não tem link (e há contatos sem link próprio).";
    }
    return "";
  }, [campanha, modelosValidos, rascunho.modelos, contatos]);

  // ------------------------------------------------------------ contatos

  async function importar(texto: string) {
    const { validos, ignoradas } = lerContatos(texto);
    if (validos.length === 0) {
      return setMsgImport({ texto: "Não achei nenhum contato com WhatsApp válido (DDD + número). Use uma linha por pessoa: Nome, WhatsApp.", erro: true });
    }
    setMsgImport({ texto: "Importando…" });
    const existentes = new Set(contatos.map((c) => c.whatsapp));
    const novos = validos.filter((v) => !existentes.has(v.whatsapp));
    const repetidos = validos.length - novos.length;
    let ordem = contatos.reduce((m, c) => Math.max(m, c.ordem), 0);
    const linhas = novos.map((v) => ({ campanha_id: id, nome: v.nome, whatsapp: v.whatsapp, link: v.link, ordem: ++ordem }));
    for (let i = 0; i < linhas.length; i += 500) {
      const { error } = await db().from("disparo_contatos").upsert(linhas.slice(i, i + 500), { onConflict: "campanha_id,whatsapp", ignoreDuplicates: true });
      if (error) {
        await carregar();
        return setMsgImport({ texto: "Parte da lista não entrou. Confira e tente de novo.", erro: true });
      }
    }
    await carregar();
    setColar("");
    const partes = [`${novos.length} contato${novos.length === 1 ? "" : "s"} adicionado${novos.length === 1 ? "" : "s"}`];
    if (repetidos) partes.push(`${repetidos} já estava${repetidos === 1 ? "" : "m"} na lista (mesmo WhatsApp)`);
    if (ignoradas.length) partes.push(`${ignoradas.length} linha${ignoradas.length === 1 ? "" : "s"} sem WhatsApp válido: ${ignoradas.slice(0, 3).map((l) => `"${l.slice(0, 40)}"`).join(", ")}${ignoradas.length > 3 ? "…" : ""}`);
    setMsgImport({ texto: partes.join(" · ") + "." });
  }

  async function arquivo(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) return setMsgImport({ texto: "Arquivo grande demais (máx. 2 MB).", erro: true });
    importar(await f.text());
  }

  async function remover(c: Contato) {
    if (!window.confirm(`Tirar ${c.nome} da campanha?`)) return;
    const { error } = await db().from("disparo_contatos").delete().eq("id", c.id);
    if (error) return setSituacao((st) => ({ ...st, [c.id]: { texto: "Não consegui remover.", erro: true } }));
    setContatos((l) => l.filter((x) => x.id !== c.id));
  }

  async function enviarUm(c: Contato, reenviar: boolean): Promise<ResultadoEnvio> {
    let r: ResultadoEnvio;
    try {
      r = resultadoDe(await postar("/api/disparos/enviar", { contato_id: c.id, mensagem: mensagemDe(c), reenviar }));
    } catch {
      r = { tipo: "rede" };
    }
    if (r.tipo === "enviado" || (r.tipo === "ja_enviado" && r.enviadoEm)) {
      const em = r.enviadoEm!;
      setContatos((l) => l.map((x) => (x.id === c.id ? { ...x, enviado_em: em, erro: null } : x)));
    }
    if (r.tipo === "falhou" && !r.bloqueio && !r.pulado) {
      // Erro deste contato que o servidor não chegou a marcar: pula daqui (fica "não enviado", com o erro)
      const { error } = await db().from("disparo_contatos").update({ pulado: true, erro: r.detalhe }).eq("id", c.id);
      if (!error) r = { ...r, pulado: true };
    }
    if (r.tipo === "falhou") {
      const f = r;
      setContatos((l) => l.map((x) => (x.id === c.id ? { ...x, erro: f.detalhe, pulado: x.pulado || Boolean(f.pulado) } : x)));
    }
    setSituacao((st) => ({ ...st, [c.id]: textoDoResultado(r) }));
    return r;
  }

  /** Pular (fica fora do disparo automático, continua "não enviado") ou voltar à fila. */
  async function pular(c: Contato, pulado: boolean) {
    const { error } = await db().from("disparo_contatos").update({ pulado }).eq("id", c.id);
    if (error) return setSituacao((st) => ({ ...st, [c.id]: { texto: "Não consegui salvar. Tente de novo.", erro: true } }));
    setContatos((l) => l.map((x) => (x.id === c.id ? { ...x, pulado } : x)));
    setSituacao((st) => ({ ...st, [c.id]: { texto: pulado ? "Pulado: fica fora do disparo" : "De volta à fila" } }));
  }

  /** Marcar como enviado à mão (mandou fora do disparo) ou desmarcar. Não manda mensagem. */
  async function marcarEnviado(c: Contato, enviado: boolean) {
    const pergunta = enviado
      ? `Marcar ${c.nome} como enviado? Não manda mensagem: só tira da fila do disparo.`
      : `Desmarcar o envio de ${c.nome}? Volta a ser "não enviado" e entra de novo na fila do disparo.`;
    if (!window.confirm(pergunta)) return;
    const enviado_em = enviado ? new Date().toISOString() : null;
    const mudar = enviado ? { enviado_em, pulado: false, erro: null } : { enviado_em };
    const { error } = await db().from("disparo_contatos").update(mudar).eq("id", c.id);
    if (error) return setSituacao((st) => ({ ...st, [c.id]: { texto: "Não consegui salvar. Tente de novo.", erro: true } }));
    setContatos((l) => l.map((x) => (x.id === c.id ? { ...x, ...mudar } : x)));
    setSituacao((st) => ({ ...st, [c.id]: { texto: enviado ? "Marcado como enviado (manual)" : "Envio desmarcado: de volta à fila" } }));
  }

  async function enviarManual(c: Contato) {
    if (enviando[c.id]) return;
    const reenviar = Boolean(c.enviado_em);
    if (reenviar && !window.confirm(`${c.nome} já recebeu em ${quando(c.enviado_em!)}. Enviar de novo?`)) return;
    if (!reenviar && bloqueio) return setSituacao((st) => ({ ...st, [c.id]: { texto: bloqueio, erro: true } }));
    setEnviando((st) => ({ ...st, [c.id]: true }));
    setSituacao((st) => ({ ...st, [c.id]: { texto: "Enviando…" } }));
    try {
      await enviarUm(c, reenviar);
    } finally {
      setEnviando((st) => ({ ...st, [c.id]: false }));
    }
  }

  const pendentes = useMemo(() => contatos.filter((c) => !c.enviado_em && !c.pulado).map((c) => ({ id: c.id, nome: c.nome })), [contatos]);
  const enviados = contatos.filter((c) => c.enviado_em).length;
  const totalFila = contatos.filter((c) => c.enviado_em || !c.pulado).length;
  const totalPulados = contatos.filter((c) => !c.enviado_em && c.pulado).length;
  const contagem = useMemo(() => Object.fromEntries(FILTROS.map((f) => [f.id, contatos.filter(f.teste).length])) as Record<Filtro, number>, [contatos]);
  const visiveis = useMemo(() => {
    const teste = FILTROS.find((f) => f.id === filtro)!.teste;
    const q = semAcento(busca.trim());
    const qd = busca.replace(/\D/g, "");
    return contatos.filter((c) => teste(c) && (!q || semAcento(c.nome).includes(q) || (qd.length > 0 && c.whatsapp.includes(qd))));
  }, [contatos, filtro, busca]);

  if (naoAchou) {
    return (
      <div>
        <Link className={s.voltar} href="/admin/disparos">
          ← Disparos
        </Link>
        <p className={s.sub}>Campanha não encontrada.</p>
      </div>
    );
  }
  if (!campanha) return <p className={s.sub}>Carregando…</p>;

  const exemplo = contatos.find((c) => modeloDe(c)?.i === aba) || contatos[0] || ({ id: "", nome: "Maria Souza", link: null } as Contato);
  const textoAba = rascunho.modelos[aba] ?? "";

  return (
    <div style={{ maxWidth: 1240 }}>
      <Link className={s.voltar} href="/admin/disparos">
        ← Disparos
      </Link>
      <div className={s.topo}>
        <input
          className={s.input}
          style={{ fontSize: 22, fontWeight: 300, height: 48, width: "100%", maxWidth: 640 }}
          aria-label="Nome da campanha"
          maxLength={120}
          value={rascunho.nome}
          onChange={(e) => setRascunho((r) => ({ ...r, nome: e.target.value }))}
          onBlur={() => {
            const nome = rascunho.nome.replace(/\s+/g, " ").trim();
            if (nome.length >= 2 && nome !== campanha.nome) salvarCampanha({ nome });
          }}
        />
        {salvo && <p className={`${s.dica} ${salvo.erro ? s.erro : ""}`}>{salvo.texto}</p>}
      </div>

      <Disparador
        tema="escuro"
        chave={`campanha_${id}`}
        chamarCanal={(corpo) => postar("/api/disparos/canal", corpo)}
        pendentes={pendentes}
        total={totalFila}
        pulados={totalPulados}
        enviados={enviados}
        enviar={(cid) => {
          const c = contatos.find((x) => x.id === cid);
          return c ? enviarUm(c, false) : Promise.resolve({ tipo: "ja_enviado" } as ResultadoEnvio);
        }}
        onCanal={setUazapiOk}
        bloqueio={bloqueio}
      />

      <section className={s.caixa}>
        <h2 className={s.titulo}>Mensagens</h2>
        <p className={s.dica} style={{ margin: "0 0 12px" }}>
          Os modelos se alternam na lista (1º contato → Modelo 1, 2º → Modelo 2…). Textos diferentes reduzem o risco de bloqueio: escreva
          a mesma mensagem com palavras diferentes.
        </p>
        <div className={s.abas}>
          {rascunho.modelos.map((_, i) => (
            <button key={i} type="button" className={`${s.aba} ${aba === i ? s.abaAtiva : ""}`} onClick={() => setAba(i)}>
              Modelo {i + 1}
            </button>
          ))}
          {rascunho.modelos.length < MAX_MODELOS && (
            <button type="button" className={s.aba} onClick={addModelo}>
              + Modelo
            </button>
          )}
        </div>
        <div className={s.grade}>
          <div>
            <textarea
              className={s.area}
              aria-label={`Texto do Modelo ${aba + 1}`}
              value={textoAba}
              onChange={(e) => setRascunho((r) => ({ ...r, modelos: r.modelos.map((t, j) => (j === aba ? e.target.value : t)) }))}
              onBlur={() => salvarModelos()}
            />
            <p className={s.dica}>
              Use <b>{"{nome}"}</b> (primeiro nome), <b>{"{nome_completo}"}</b> e <b>{"{link}"}</b>. <b>*texto*</b> sai em negrito.{" "}
              {rascunho.modelos.length > 1 && (
                <button type="button" className={`${s.botaoPequeno} ${s.botaoPerigo}`} onClick={() => tirarModelo(aba)}>
                  Apagar Modelo {aba + 1}
                </button>
              )}
            </p>
            <div className={s.linha} style={{ marginTop: 12 }}>
              <input
                className={s.input}
                type="url"
                placeholder="Link da campanha para {link} (opcional)"
                aria-label="Link da campanha"
                maxLength={500}
                value={rascunho.link}
                onChange={(e) => setRascunho((r) => ({ ...r, link: e.target.value }))}
                onBlur={() => {
                  const link = rascunho.link.trim() || null;
                  if (link !== (campanha.link || null)) salvarCampanha({ link });
                }}
              />
            </div>
            <p className={s.dica}>Se o contato tiver link próprio (3ª coluna da importação), ele vale no lugar deste.</p>
          </div>
          <div className={s.previa} aria-label="Prévia da mensagem">
            <div className={s.previaRotulo}>Prévia para {exemplo.nome}</div>
            <div className={s.balao}>{formatoZap(preencherModelo(textoAba, { nome: exemplo.nome, link: exemplo.link || rascunho.link }))}</div>
          </div>
        </div>
      </section>

      <section className={s.caixa}>
        <h2 className={s.titulo}>Adicionar contatos</h2>
        <textarea
          className={s.area}
          style={{ minHeight: 110 }}
          aria-label="Colar contatos"
          placeholder={"Cole aqui, um por linha (pode copiar direto da planilha):\nMaria Souza, (82) 99999-1111\nJoão Lima; 82988887777; https://link-pessoal (opcional)"}
          value={colar}
          onChange={(e) => setColar(e.target.value)}
        />
        <div className={s.linha} style={{ marginTop: 10 }}>
          <button type="button" className={s.botao} onClick={() => importar(colar)} disabled={!colar.trim()}>
            Adicionar à lista
          </button>
          <label className={s.botaoPequeno} style={{ display: "inline-flex", alignItems: "center", height: 40 }}>
            Importar CSV
            <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={arquivo} style={{ display: "none" }} />
          </label>
        </div>
        <p className={s.dica}>
          Nome e WhatsApp com DDD (com ou sem 55). WhatsApp repetido entra uma vez só. No CSV, use colunas nome e telefone/whatsapp.
        </p>
        {msgImport && <p className={`${s.dica} ${msgImport.erro ? s.erro : s.ok}`}>{msgImport.texto}</p>}
      </section>

      <div className={s.linha} style={{ marginBottom: 10 }}>
        <div className={s.abas} style={{ margin: 0 }}>
          {FILTROS.map((f) => (
            <button key={f.id} type="button" className={`${s.aba} ${filtro === f.id ? s.abaAtiva : ""}`} onClick={() => setFiltro(f.id)}>
              {f.rotulo} ({contagem[f.id]})
            </button>
          ))}
        </div>
        <input
          className={s.input}
          style={{ maxWidth: 320, height: 34 }}
          type="search"
          aria-label="Buscar contato"
          placeholder="Buscar por nome ou WhatsApp"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </div>

      <div className={s.tabelaCaixa}>
        {contatos.length === 0 ? (
          <p className={s.vazio}>Nenhum contato ainda. Cole a lista acima.</p>
        ) : visiveis.length === 0 ? (
          <p className={s.vazio}>Ninguém neste filtro.</p>
        ) : (
          <table className={s.tabela}>
            <thead>
              <tr>
                <th>#</th>
                <th>Nome</th>
                <th>WhatsApp</th>
                <th>Situação</th>
                <th style={{ textAlign: "right" }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c) => {
                const m = modeloDe(c);
                const st = situacao[c.id];
                return (
                  <tr key={c.id}>
                    <td className={s.suave}>{contatos.indexOf(c) + 1}</td>
                    <td>{c.nome}</td>
                    <td className={s.suave}>{formatarZap(c.whatsapp)}</td>
                    <td>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                        {m && <span className={`${s.selo} ${s.seloModelo}`}>Modelo {m.i + 1}</span>}
                        {c.enviado_em ? (
                          <span className={`${s.selo} ${s.seloEnviado}`}>Enviado {quando(c.enviado_em)}</span>
                        ) : c.erro ? (
                          <span className={`${s.selo} ${s.seloErro}`} title={c.erro}>
                            Falhou
                          </span>
                        ) : (
                          <span className={`${s.selo} ${s.seloPendente}`}>Não enviado</span>
                        )}
                        {c.pulado && !c.enviado_em && <span className={`${s.selo} ${s.seloModelo}`}>Pulado</span>}
                      </div>
                      {(st || (c.erro && !c.enviado_em)) && (
                        <div className={`${s.dica} ${st?.erro || (!st && c.erro) ? s.erro : ""}`} style={{ marginTop: 4 }}>
                          {st?.texto || c.erro}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className={s.acoes}>
                        <button
                          type="button"
                          className={`${s.botaoPequeno} ${c.enviado_em ? "" : s.botaoVerde}`}
                          disabled={!uazapiOk || !!enviando[c.id] || !m}
                          title={c.enviado_em ? "Já enviado. Clique para enviar de novo (pede confirmação)." : "Envia agora (respeita as travas)"}
                          onClick={() => enviarManual(c)}
                        >
                          {enviando[c.id] ? "Enviando…" : c.enviado_em ? "Enviado ✓" : "Enviar"}
                        </button>
                        {!c.enviado_em && (
                          <button
                            type="button"
                            className={s.botaoPequeno}
                            title={c.pulado ? "Volta para o disparo automático" : "Tira do disparo automático. Continua na lista como não enviado."}
                            onClick={() => pular(c, !c.pulado)}
                          >
                            {c.pulado ? "Voltar à fila" : "Pular"}
                          </button>
                        )}
                        <button
                          type="button"
                          className={s.botaoPequeno}
                          disabled={!!enviando[c.id]}
                          title={c.enviado_em ? "Volta a ser não enviado (ex.: marcou por engano)" : "Já mandei por fora: marca como enviado sem mandar mensagem"}
                          onClick={() => marcarEnviado(c, !c.enviado_em)}
                        >
                          {c.enviado_em ? "Desmarcar envio" : "Marcar como enviado"}
                        </button>
                        <button type="button" className={`${s.botaoPequeno} ${s.botaoPerigo}`} onClick={() => remover(c)}>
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

      <div className={s.linha} style={{ marginTop: 28 }}>
        <button type="button" className={`${s.botaoPequeno} ${s.botaoPerigo}`} onClick={apagarCampanha}>
          Apagar campanha
        </button>
      </div>
    </div>
  );
}
