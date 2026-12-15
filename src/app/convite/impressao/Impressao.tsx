"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { EVENTO } from "../evento";
import { Logo } from "../visual";
import { formatarZap, limparTexto, supabaseConfigurado } from "../util";
import s from "./impressao.module.css";

/*
 * Lista de convidados para imprimir: todos, em ordem alfabética, com coluna de presença
 * para marcar na entrada. Mesma senha da /convite/lista e /convite/envio.
 */

type Convidado = { codigo: string; nome: string; whatsapp: string | null; confirmado_em: string | null };

const CHAVE_SENHA = "markup_lista_senha";
const PREVIA: Convidado[] = [
  { codigo: "A", nome: "Zeca Andrade", whatsapp: "82999990001", confirmado_em: "2026-12-10T12:00:00Z" },
  { codigo: "B", nome: "Ana Beatriz Costa", whatsapp: "82988880002", confirmado_em: null },
  { codigo: "C", nome: "Élida Souza", whatsapp: null, confirmado_em: "2026-12-11T12:00:00Z" },
  { codigo: "D", nome: "bruno lima", whatsapp: "8277770003", confirmado_em: null },
  { codigo: "E", nome: "Carla Menezes", whatsapp: "82966660004", confirmado_em: "2026-12-12T12:00:00Z" },
];

const ordenar = (lista: Convidado[]) =>
  [...lista].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base", ignorePunctuation: true }));

function dataDoEvento(): string {
  if (!EVENTO.data) return "";
  const [a, m, d] = EVENTO.data.split("-").map(Number);
  const data = new Date(a, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return EVENTO.hora ? `${data} · ${EVENTO.hora}` : data;
}

export default function Impressao({ previa }: { previa: boolean }) {
  const [senha, setSenha] = useState("");
  const [convidados, setConvidados] = useState<Convidado[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [mostrarZap, setMostrarZap] = useState(false);
  const [mostrarConfirmacao, setMostrarConfirmacao] = useState(true);
  const [quem, setQuem] = useState<"todos" | "confirmados">("todos");

  const carregar = useCallback(
    async (comSenha: string) => {
      setCarregando(true);
      setErro("");
      try {
        if (previa) {
          setConvidados(PREVIA);
          return;
        }
        if (!supabaseConfigurado) {
          setErro("Supabase não configurado.");
          return;
        }
        /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
        const { data, error } = await (createClient() as any).rpc("listar_convidados", { p_senha: comSenha, p_evento: EVENTO.evento_id });
        if (error) throw new Error(String(error.message || "erro"));
        try {
          sessionStorage.setItem(CHAVE_SENHA, comSenha);
        } catch {}
        setConvidados(
          ((data || []) as Convidado[]).map((c) => ({ ...c, nome: limparTexto(c.nome || "") })).filter((c) => c.nome)
        );
      } catch (e) {
        if (String((e as Error).message).includes("senha_incorreta")) {
          try {
            sessionStorage.removeItem(CHAVE_SENHA);
          } catch {}
          setConvidados(null);
          setErro("Senha incorreta.");
        } else setErro("Não consegui carregar a lista. Tente de novo.");
      } finally {
        setCarregando(false);
      }
    },
    [previa]
  );

  useEffect(() => {
    if (previa) {
      carregar("");
      return;
    }
    try {
      const guardada = sessionStorage.getItem(CHAVE_SENHA);
      if (guardada) {
        setSenha(guardada);
        carregar(guardada);
      }
    } catch {}
  }, [previa, carregar]);

  const lista = useMemo(() => {
    if (!convidados) return [];
    const base = quem === "confirmados" ? convidados.filter((c) => c.confirmado_em) : convidados;
    return ordenar(base);
  }, [convidados, quem]);
  const totalConfirmados = convidados?.filter((c) => c.confirmado_em).length ?? 0;

  if (!convidados) {
    return (
      <main className={s.raiz}>
        <form
          className={s.entrada}
          onSubmit={(e) => {
            e.preventDefault();
            if (senha) carregar(senha);
          }}
        >
          <Logo largura={150} />
          <h1 className={s.entradaTitulo}>Lista para imprimir</h1>
          <p className={s.entradaTexto}>Use a mesma senha da lista de confirmações.</p>
          <input
            className={s.input}
            type="password"
            placeholder="Senha"
            aria-label="Senha"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            autoFocus
          />
          <button className={s.botao} type="submit" disabled={carregando || !senha}>
            {carregando ? "Carregando…" : "Entrar"}
          </button>
          {erro && (
            <p className={s.erro} role="alert">
              {erro}
            </p>
          )}
        </form>
      </main>
    );
  }

  return (
    <main className={s.raiz}>
      <div className={s.barra}>
        <div className={s.opcoes}>
          <div className={s.grupo}>
            <button type="button" className={quem === "todos" ? s.opcaoAtiva : s.opcao} onClick={() => setQuem("todos")}>
              Todos ({convidados.length})
            </button>
            <button type="button" className={quem === "confirmados" ? s.opcaoAtiva : s.opcao} onClick={() => setQuem("confirmados")}>
              Só confirmados ({totalConfirmados})
            </button>
          </div>
          <label className={s.check}>
            <input type="checkbox" checked={mostrarConfirmacao} onChange={(e) => setMostrarConfirmacao(e.target.checked)} />
            Coluna &quot;Confirmou&quot;
          </label>
          <label className={s.check}>
            <input type="checkbox" checked={mostrarZap} onChange={(e) => setMostrarZap(e.target.checked)} />
            Coluna WhatsApp
          </label>
        </div>
        <div className={s.grupo}>
          <button type="button" className={s.opcao} onClick={() => carregar(senha)} disabled={carregando || previa}>
            {carregando ? "Atualizando…" : "Atualizar"}
          </button>
          <button type="button" className={s.botaoImprimir} onClick={() => window.print()}>
            Imprimir
          </button>
        </div>
      </div>

      <article className={s.folha}>
        <header className={s.cabecalho}>
          <Logo largura={120} />
          <div className={s.cabecalhoTexto}>
            <div className={s.titulo}>Premiação de fim de ano Markup {EVENTO.ano}</div>
            <div className={s.sub}>
              {[dataDoEvento(), EVENTO.local].filter(Boolean).join(" · ")}
            </div>
            <div className={s.sub}>
              {quem === "confirmados" ? "Convidados confirmados" : "Lista de convidados"} · {lista.length}{" "}
              {lista.length === 1 ? "pessoa" : "pessoas"}
              {quem === "todos" && mostrarConfirmacao ? ` · ${totalConfirmados} confirmados` : ""}
            </div>
          </div>
        </header>

        <table className={s.tabela}>
          <thead>
            <tr>
              <th className={s.colNum}>Nº</th>
              <th>Nome</th>
              {mostrarZap && <th className={s.colZap}>WhatsApp</th>}
              {mostrarConfirmacao && <th className={s.colConf}>Confirmou</th>}
              <th className={s.colPresenca}>Presença</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((c, i) => (
              <tr key={c.codigo}>
                <td className={s.colNum}>{i + 1}</td>
                <td className={s.nome}>{c.nome}</td>
                {mostrarZap && <td className={s.colZap}>{c.whatsapp ? formatarZap(c.whatsapp) : "—"}</td>}
                {mostrarConfirmacao && <td className={s.colConf}>{c.confirmado_em ? "✓ Sim" : ""}</td>}
                <td className={s.colPresenca}>
                  <span className={s.caixa} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {lista.length === 0 && <p className={s.vazio}>Ninguém nesta lista.</p>}
      </article>
    </main>
  );
}
