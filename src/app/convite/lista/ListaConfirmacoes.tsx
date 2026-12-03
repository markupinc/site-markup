"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { EVENTO } from "../evento";
import { formatarZap, soDigitos, supabaseConfigurado } from "../util";
import { Logo } from "../visual";
import s from "./lista.module.css";

const CHAVE_SENHA = "markup_lista_senha";

interface Registro {
  nome: string;
  whatsapp: string;
  imobiliaria: string;
  criado_em: string;
  atualizado_em: string;
}

const MSG = {
  senha: "Senha incorreta.",
  config: "Preencha o Supabase na configuração.",
  falha: "Não consegui carregar a lista. Tente de novo.",
};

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
const horaAgora = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Maceio", hour: "2-digit", minute: "2-digit", hour12: false }).format(d);

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function baixarPlanilha(registros: Registro[]) {
  const celula = (v: string) => {
    let t = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; // não deixa o Excel interpretar como fórmula
    return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const linhas = [
    ["Nome", "WhatsApp", "Imobiliária", "Confirmou em"],
    ...registros.map((r) => [r.nome, formatarZap(r.whatsapp), r.imobiliaria, quando(r.criado_em)]),
  ];
  const csv = "﻿" + linhas.map((l) => l.map(celula).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "confirmacoes-almoco-markup.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ListaConfirmacoes({ previa }: { previa: boolean }) {
  const [senha, setSenha] = useState("");
  const [registros, setRegistros] = useState<Registro[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);

  async function carregar(comSenha: string) {
    setCarregando(true);
    setErro("");
    try {
      if (previa) {
        const agora = Date.now();
        setRegistros([
          { nome: "Maria Souza", whatsapp: "82999887766", imobiliaria: "Imobiliária Exemplo", criado_em: new Date(agora - 2 * 3600_000).toISOString(), atualizado_em: new Date(agora - 2 * 3600_000).toISOString() },
          { nome: "João Lima", whatsapp: "8233445566", imobiliaria: "Autônomo", criado_em: new Date(agora - 3 * 86400_000).toISOString(), atualizado_em: new Date(agora - 3 * 86400_000).toISOString() },
        ]);
        setAtualizadoEm(new Date());
        return;
      }
      if (!supabaseConfigurado) {
        setErro(MSG.config);
        return;
      }
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      const { data, error } = await (createClient() as any).rpc("listar_confirmacoes", { p_senha: comSenha, p_evento: EVENTO.evento_id });
      if (error) {
        if (String(error.message || "").includes("senha_incorreta")) {
          try {
            sessionStorage.removeItem(CHAVE_SENHA);
          } catch {}
          setRegistros(null);
          setErro(MSG.senha);
        } else {
          setErro(MSG.falha);
        }
        return;
      }
      try {
        sessionStorage.setItem(CHAVE_SENHA, comSenha);
      } catch {}
      setRegistros((data as Registro[]) || []);
      setAtualizadoEm(new Date());
    } catch {
      setErro(MSG.falha);
    } finally {
      setCarregando(false);
    }
  }

  // Prévia: mostra os dados de teste. Senão, reaproveita a senha desta aba.
  useEffect(() => {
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

  function entrar(e: FormEvent) {
    e.preventDefault();
    if (!senha || carregando) return;
    carregar(senha);
  }

  function sair() {
    try {
      sessionStorage.removeItem(CHAVE_SENHA);
    } catch {}
    setSenha("");
    setRegistros(null);
    setBusca("");
    setErro("");
  }

  const filtrados = useMemo(() => {
    if (!registros) return [];
    const q = semAcento(busca.trim());
    if (!q) return registros;
    const qd = soDigitos(busca);
    return registros.filter(
      (r) => semAcento(r.nome).includes(q) || semAcento(r.imobiliaria).includes(q) || (qd.length > 0 && r.whatsapp.includes(qd))
    );
  }, [registros, busca]);

  const novos24h = useMemo(() => {
    if (!registros || !atualizadoEm) return 0;
    const limite = atualizadoEm.getTime() - 24 * 3600_000;
    return registros.filter((r) => new Date(r.criado_em).getTime() > limite).length;
  }, [registros, atualizadoEm]);

  return (
    <div className={s.raiz}>
      <header className={s.topo}>
        <Logo largura={96} />
        <div className={s.topoTexto}>
          <div className={s.topoTitulo}>Premiação de fim de ano</div>
          <div className={s.topoSub}>Confirmações</div>
        </div>
      </header>

      {registros === null ? (
        <div className={s.entrada}>
          <form className={s.cartaoEntrada} onSubmit={entrar}>
            <span style={{ display: "flex", justifyContent: "center" }}><Logo largura={140} /></span>
            <h1 className={s.titulo}>Lista de confirmações</h1>
            <p className={s.texto}>Área interna. Digite a senha da lista.</p>
            <input
              className={s.input}
              type="password"
              autoComplete="current-password"
              aria-label="Senha da lista"
              placeholder="Senha"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
            <button type="submit" className={`${s.botaoPreto} ${s.botaoLargo}`} disabled={carregando}>
              {carregando ? "Carregando…" : "Ver confirmações"}
            </button>
            {erro && (
              <p className={s.erro} role="alert">
                {erro}
              </p>
            )}
          </form>
        </div>
      ) : (
        <main className={s.painel}>
          <div className={s.resumo}>
            <div className={s.total}>
              <span className={s.totalNumero}>{registros.length}</span>
              <span className={s.totalRotulo}>CONFIRMADOS</span>
              {novos24h > 0 && <span className={s.novos}>+{novos24h} nas últimas 24h</span>}
            </div>
            <div className={s.botoes}>
              <button type="button" className={s.botaoClaro} onClick={() => carregar(senha)} disabled={carregando}>
                {carregando ? "Atualizando…" : "Atualizar"}
              </button>
              <button type="button" className={s.botaoClaro} onClick={() => baixarPlanilha(registros)}>
                Baixar planilha
              </button>
              <button type="button" className={s.botaoPreto} onClick={sair}>
                Sair
              </button>
            </div>
          </div>

          {erro && (
            <p className={s.erro} role="alert" style={{ margin: "0 0 14px" }}>
              {erro}
            </p>
          )}

          <input
            className={`${s.input} ${s.busca}`}
            type="search"
            aria-label="Buscar"
            placeholder="Buscar por nome, imobiliária ou WhatsApp"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />

          <div className={s.tabelaCaixa}>
            {registros.length === 0 ? (
              <p className={s.vazio}>Ninguém confirmou ainda.</p>
            ) : filtrados.length === 0 ? (
              <p className={s.vazio}>Nenhum resultado para a busca.</p>
            ) : (
              <table className={s.tabela}>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Nome</th>
                    <th>WhatsApp</th>
                    <th>Imobiliária</th>
                    <th>Confirmou em</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((r) => (
                    <tr key={r.whatsapp}>
                      <td className={s.numero} data-rotulo="#">
                        {registros.indexOf(r) + 1}
                      </td>
                      <td className={s.nome} data-rotulo="Nome">
                        {r.nome}
                      </td>
                      <td data-rotulo="WhatsApp">
                        <a className={s.zap} href={`https://wa.me/55${r.whatsapp}`} target="_blank" rel="noopener noreferrer">
                          {formatarZap(r.whatsapp)}
                        </a>
                      </td>
                      <td data-rotulo="Imobiliária">{r.imobiliaria}</td>
                      <td data-rotulo="Confirmou em">{quando(r.criado_em)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {atualizadoEm && <p className={s.atualizado}>Atualizado às {horaAgora(atualizadoEm)}</p>}
        </main>
      )}
    </div>
  );
}
