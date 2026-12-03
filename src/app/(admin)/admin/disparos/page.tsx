"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import s from "./disparos-admin.module.css";
import { MODELOS_INICIAIS } from "./modelos";

// Admin → Disparos: campanhas de WhatsApp pelo Uazapi, cada uma com a sua lista.
// O convite da premiação continua em /convite/envio (lista própria, com link pessoal).

interface Campanha {
  id: string;
  nome: string;
  arquivada: boolean;
  criado_em: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const db = () => createClient() as any;

export default function DisparosPage() {
  const router = useRouter();
  const [campanhas, setCampanhas] = useState<Campanha[] | null>(null);
  const [numeros, setNumeros] = useState<Record<string, { total: number; enviados: number }>>({});
  const [verArquivadas, setVerArquivadas] = useState(false);
  const [nome, setNome] = useState("");
  const [msg, setMsg] = useState<{ texto: string; erro?: boolean } | null>(null);

  async function carregar() {
    const { data } = await db().from("disparo_campanhas").select("id, nome, arquivada, criado_em").order("criado_em", { ascending: false });
    const cs = (data as Campanha[]) || [];
    // Contagem por campanha (só o número, sem baixar os contatos)
    const contar = async (id: string, soEnviados: boolean) => {
      let q = db().from("disparo_contatos").select("id", { count: "exact", head: true }).eq("campanha_id", id);
      if (soEnviados) q = q.not("enviado_em", "is", null);
      return ((await q).count as number) || 0;
    };
    const pares = await Promise.all(cs.map(async (c) => [c.id, { total: await contar(c.id, false), enviados: await contar(c.id, true) }] as const));
    setNumeros(Object.fromEntries(pares));
    setCampanhas(cs);
  }

  useEffect(() => {
    // carga assíncrona: o setState só acontece depois da resposta do banco
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, []);

  async function criar(e: FormEvent) {
    e.preventDefault();
    const n = nome.replace(/\s+/g, " ").trim();
    if (n.length < 2) return setMsg({ texto: "Dê um nome para a campanha.", erro: true });
    setMsg({ texto: "Criando…" });
    const { data, error } = await db().from("disparo_campanhas").insert({ nome: n, modelos: MODELOS_INICIAIS }).select("id").single();
    if (error || !data) return setMsg({ texto: "Não consegui criar. Tente de novo.", erro: true });
    router.push(`/admin/disparos/${data.id}`);
  }

  async function arquivar(c: Campanha) {
    await db().from("disparo_campanhas").update({ arquivada: !c.arquivada }).eq("id", c.id);
    carregar();
  }

  const lista = (campanhas || []).filter((c) => c.arquivada === verArquivadas);
  const qtdArquivadas = (campanhas || []).filter((c) => c.arquivada).length;

  return (
    <div style={{ maxWidth: 1100 }}>
      <div className={s.topo}>
        <h1 className={s.h1}>Disparos</h1>
        <p className={s.sub}>
          Campanhas de WhatsApp pelo Uazapi, com travas contra bloqueio: intervalo sorteado entre mensagens, pausa a cada lote, limite por
          dia e horário de envio. Tudo o que é enviado fica marcado, então dá para parar e continuar depois de onde parou.
        </p>
      </div>

      <section className={`${s.caixa} ${s.cartaoConvite}`}>
        <div>
          <h2 className={s.titulo} style={{ margin: 0 }}>
            Convite · Premiação de fim de ano
          </h2>
          <p className={s.dica} style={{ margin: "4px 0 0" }}>
            Lista dos corretores com link pessoal do convite. Usa o mesmo número e as mesmas travas.
          </p>
        </div>
        <a className={s.botaoPequeno} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }} href="/convite/envio" target="_blank" rel="noopener noreferrer">
          Abrir envio do convite ↗
        </a>
      </section>

      <section className={s.caixa}>
        <h2 className={s.titulo}>Nova campanha</h2>
        <form className={s.linha} onSubmit={criar}>
          <input
            className={s.input}
            placeholder="Nome (ex.: Clientes Horizon · lançamento março)"
            aria-label="Nome da nova campanha"
            maxLength={120}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
          <button type="submit" className={s.botao}>
            Criar campanha
          </button>
        </form>
        {msg && <p className={`${s.dica} ${msg.erro ? s.erro : ""}`}>{msg.texto}</p>}
      </section>

      <div className={s.abas}>
        <button type="button" className={`${s.aba} ${!verArquivadas ? s.abaAtiva : ""}`} onClick={() => setVerArquivadas(false)}>
          Ativas
        </button>
        <button type="button" className={`${s.aba} ${verArquivadas ? s.abaAtiva : ""}`} onClick={() => setVerArquivadas(true)}>
          Arquivadas ({qtdArquivadas})
        </button>
      </div>

      <div className={s.tabelaCaixa}>
        {campanhas === null ? (
          <p className={s.vazio}>Carregando…</p>
        ) : lista.length === 0 ? (
          <p className={s.vazio}>{verArquivadas ? "Nenhuma campanha arquivada." : "Nenhuma campanha ainda. Crie a primeira acima."}</p>
        ) : (
          <table className={s.tabela}>
            <thead>
              <tr>
                <th>Campanha</th>
                <th>Contatos</th>
                <th>Enviados</th>
                <th>Criada em</th>
                <th style={{ textAlign: "right" }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => {
                const n = numeros[c.id] || { total: 0, enviados: 0 };
                return (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/admin/disparos/${c.id}`}>{c.nome}</Link>
                    </td>
                    <td>{n.total}</td>
                    <td>
                      {n.enviados}
                      {n.total > 0 && <span className={s.suave}> ({Math.round((n.enviados / n.total) * 100)}%)</span>}
                    </td>
                    <td className={s.suave}>{new Date(c.criado_em).toLocaleDateString("pt-BR")}</td>
                    <td>
                      <div className={s.acoes}>
                        <Link className={s.botaoPequeno} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }} href={`/admin/disparos/${c.id}`}>
                          Abrir
                        </Link>
                        <button type="button" className={s.botaoPequeno} onClick={() => arquivar(c)}>
                          {c.arquivada ? "Desarquivar" : "Arquivar"}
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
    </div>
  );
}
