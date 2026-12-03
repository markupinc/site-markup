"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { EVENTO } from "../evento";
import { formatarZap, limparTexto, mascaraZap, normalizarZap, primeiroNome, soDigitos, supabaseConfigurado } from "../util";
import { Logo } from "../visual";
import l from "../lista/lista.module.css";
import s from "./envio.module.css";

// Mesma senha (e mesma sessão) da lista de confirmações
const CHAVE_SENHA = "markup_lista_senha";
const CHAVE_MENSAGEM = "markup_envio_mensagem";

const MENSAGEM_PADRAO = `Olá, {nome}! Tudo bem?

A Markup preparou um convite especial pra você: a Premiação de fim de ano Markup, dia 15/12, das 12h às 15h30, no Marô.

Abra o seu convite e confirme sua presença por lá: {link}`;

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
}
type Filtro = "todos" | "sem" | "enviar" | "enviados" | "confirmados";

const FILTROS: { id: Filtro; rotulo: string; teste: (c: Convidado) => boolean }[] = [
  { id: "todos", rotulo: "Todos", teste: () => true },
  { id: "sem", rotulo: "Sem WhatsApp", teste: (c) => !c.whatsapp },
  { id: "enviar", rotulo: "A enviar", teste: (c) => !!c.whatsapp && !c.enviado_em },
  { id: "enviados", rotulo: "Enviados", teste: (c) => !!c.enviado_em },
  { id: "confirmados", rotulo: "Confirmados", teste: (c) => !!c.confirmado_em },
];

// dd/mm às hh:mm no horário de Maceió
function quando(iso: string): string {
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
  ];
}

export default function EnvioConvites({ previa }: { previa: boolean }) {
  const [senha, setSenha] = useState("");
  const [convidados, setConvidados] = useState<Convidado[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [mensagem, setMensagem] = useState(MENSAGEM_PADRAO);
  const [rascunho, setRascunho] = useState<Record<string, { nome: string; whatsapp: string }>>({});
  const [situacao, setSituacao] = useState<Record<string, { texto: string; erro?: boolean }>>({});
  const [copiado, setCopiado] = useState("");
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
      const salva = localStorage.getItem(CHAVE_MENSAGEM);
      if (salva) setMensagem(salva);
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

  function mudarMensagem(texto: string) {
    setMensagem(texto);
    try {
      localStorage.setItem(CHAVE_MENSAGEM, texto);
    } catch {}
  }

  const linkDe = (c: Convidado) => `${window.location.origin}/convite/${c.codigo}`;
  const mensagemDe = (c: Convidado) =>
    mensagem.replaceAll("{nome_completo}", c.nome).replaceAll("{nome}", primeiroNome(c.nome)).replaceAll("{link}", linkDe(c));

  async function copiar(texto: string, chave: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(chave);
      setTimeout(() => setCopiado((atual) => (atual === chave ? "" : atual)), 2000);
    } catch {
      window.prompt("Copie o texto:", texto);
    }
  }

  async function enviar(c: Convidado) {
    if (!c.whatsapp) return;
    // abre o WhatsApp já no clique (fora disso o navegador pode bloquear a janela)
    window.open(`https://wa.me/55${c.whatsapp}?text=${encodeURIComponent(mensagemDe(c))}`, "_blank", "noopener");
    const agora = new Date().toISOString();
    setConvidados((lista) => (lista ? lista.map((x) => (x.codigo === c.codigo ? { ...x, enviado_em: agora } : x)) : lista));
    if (previa) return;
    try {
      await rpc("marcar_convite_enviado", { p_senha: senha, p_codigo: c.codigo });
    } catch (e) {
      if (String((e as Error).message).includes("senha_incorreta")) sairPorSenha();
      else setSituacao((st) => ({ ...st, [c.codigo]: { texto: "Não marquei como enviado. Tente de novo.", erro: true } }));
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

          <section className={s.caixa}>
            <h2 className={s.caixaTitulo}>Mensagem do WhatsApp</h2>
            <textarea className={s.mensagem} value={mensagem} onChange={(e) => mudarMensagem(e.target.value)} aria-label="Mensagem do WhatsApp" />
            <p className={s.dica}>
              Use <b>{"{nome}"}</b> para o primeiro nome, <b>{"{nome_completo}"}</b> e <b>{"{link}"}</b> para o link pessoal de cada um. O texto fica
              salvo neste navegador.{" "}
              {mensagem !== MENSAGEM_PADRAO && (
                <button type="button" className={s.botaoPequeno} style={{ height: 26 }} onClick={() => mudarMensagem(MENSAGEM_PADRAO)}>
                  Voltar ao texto padrão
                </button>
              )}
            </p>
          </section>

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
                            {c.confirmado_em && <span className={`${s.selo} ${s.seloConfirmado}`}>Confirmou {quando(c.confirmado_em)}</span>}
                            {c.enviado_em ? (
                              <span className={`${s.selo} ${s.seloEnviado}`}>Enviado {quando(c.enviado_em)}</span>
                            ) : (
                              <span className={`${s.selo} ${s.seloPendente}`}>Não enviado</span>
                            )}
                          </div>
                        </td>
                        <td data-rotulo="Ações">
                          <div className={s.acoes}>
                            <button
                              type="button"
                              className={s.botaoZap}
                              disabled={!c.whatsapp}
                              title={c.whatsapp ? "Abre o WhatsApp com a mensagem pronta" : "Coloque o WhatsApp primeiro"}
                              onClick={() => enviar(c)}
                            >
                              {c.enviado_em ? "Enviar de novo" : "Enviar no WhatsApp"}
                            </button>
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
