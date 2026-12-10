"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import s from "./disparos.module.css";
import { contagem, hora, TEXTO_MOTIVO, type InfoFila, type MotivoEspera, type ResultadoEnvio } from "./mensagem";

// Disparo pelo Uazapi com travas anti-bloqueio (usado em /convite/envio e /admin/disparos/[id]).
// As travas moram no servidor (disparo_reservar): aqui é só o "motorista" da fila. Tudo o que
// foi enviado fica marcado no banco, então se a internet cair ou a página fechar, basta
// clicar em Continuar: segue do próximo não enviado, respeitando o intervalo/pausa que faltava.

export interface Regras {
  intervalo_min: number;
  intervalo_max: number;
  lote: number;
  pausa_min: number;
  pausa_max: number;
  limite_dia: number;
  hora_inicio: number;
  hora_fim: number;
}
interface Canal {
  configurado: boolean;
  servidor: string;
  token: string;
  regras: Regras | null;
  situacao: (InfoFila & { ok: boolean }) | null;
}
type Fase =
  | { tipo: "parada" }
  | { tipo: "enviando"; nome: string }
  | { tipo: "esperando"; motivo: MotivoEspera; ate: number }
  | { tipo: "sem_internet"; ate: number }
  | { tipo: "erro"; texto: string }
  | { tipo: "concluida" };

interface Props {
  tema: "claro" | "escuro";
  /** Identifica a lista (guarda "estava enviando" neste navegador). */
  chave: string;
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  chamarCanal: (corpo: Record<string, unknown>) => Promise<any>;
  /** Quem falta enviar, na ordem da lista (só quem tem WhatsApp). */
  pendentes: { id: string; nome: string }[];
  /** Quantos têm WhatsApp e quantos já foram enviados. */
  total: number;
  enviados: number;
  /** Envia um (a página atualiza a própria lista). */
  enviar: (id: string) => Promise<ResultadoEnvio>;
  onCanal?: (configurado: boolean) => void;
  /** Motivo para não deixar iniciar (ex.: modelo ainda com texto de exemplo). */
  bloqueio?: string;
  /** Quantos estão pulados (fora da fila, ainda não enviados). */
  pulados?: number;
  /** Segunda fila na mesma página (ex.: lembrete): esconde a configuração do Uazapi e o editor de travas. */
  semCanal?: boolean;
  titulo?: string;
  /** Texto de ajuda abaixo dos botões e texto da fila vazia. */
  ajuda?: string;
  vazio?: string;
}

const ERROS_CANAL: Record<string, string> = {
  servidor_invalido: "Link do servidor inválido. Use o endereço completo, começando com https://",
  token_invalido: "Cole o token da instância.",
  regras_invalidas: "Confira os números: o mínimo não pode passar do máximo, intervalo a partir de 5 s e o horário de início antes do fim.",
  senha_incorreta: "Sessão expirada. Entre de novo.",
  nao_autorizado: "Sessão expirada. Entre de novo.",
};

/** Data local (relógio do navegador) de um horário do servidor. */
const local = (iso: string | undefined, agoraServidor: string | undefined) =>
  iso ? Date.now() + (Date.parse(iso) - (agoraServidor ? Date.parse(agoraServidor) : Date.now())) : Date.now();

function previsao(n: number, r: Regras | null): string {
  if (!r || n <= 0) return "";
  const seg = n * ((r.intervalo_min + r.intervalo_max) / 2) + Math.floor((n - 1) / r.lote) * ((r.pausa_min + r.pausa_max) / 2) * 60;
  const min = Math.round(seg / 60);
  return min < 60 ? `${Math.max(1, min)} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
}

export default function Disparador({
  tema,
  chave,
  chamarCanal,
  pendentes,
  total,
  enviados,
  enviar,
  onCanal,
  bloqueio,
  pulados = 0,
  semCanal = false,
  titulo = "Disparo automático",
  ajuda,
  vazio = "Ninguém na fila (coloque os WhatsApps).",
}: Props) {
  const [canal, setCanal] = useState<Canal | null>(null);
  const [formUazapi, setFormUazapi] = useState({ aberto: false, servidor: "", token: "" });
  const [msgCanal, setMsgCanal] = useState<{ texto: string; erro?: boolean } | null>(null);
  const [regras, setRegras] = useState<Regras | null>(null);
  const [regrasAbertas, setRegrasAbertas] = useState(false);
  const [msgRegras, setMsgRegras] = useState<{ texto: string; erro?: boolean } | null>(null);
  const [rodando, setRodando] = useState(false);
  const [fase, setFase] = useState<Fase>({ tipo: "parada" });
  const [log, setLog] = useState<{ ms: number; texto: string; erro?: boolean }[]>([]);
  const [estavaRodando, setEstavaRodando] = useState(false);
  const [agora, setAgora] = useState(0);

  const token = useRef(0);
  const pendentesRef = useRef(pendentes);
  const enviarRef = useRef(enviar);
  useEffect(() => {
    pendentesRef.current = pendentes;
    enviarRef.current = enviar;
  });

  const chaveRodando = `disparo_rodando_${chave}`;
  const anotar = (texto: string, erro?: boolean) => setLog((l) => [{ ms: Date.now(), texto, erro }, ...l].slice(0, 12));

  async function atualizarCanal(corpo: Record<string, unknown> = {}) {
    const avisar = corpo.regras ? setMsgRegras : setMsgCanal;
    try {
      const json = await chamarCanal(corpo);
      if (!json?.ok) {
        avisar({ texto: ERROS_CANAL[json?.erro] || "Não consegui salvar. Tente de novo.", erro: true });
        return false;
      }
      const c = json as Canal;
      setCanal(c);
      if (c.regras) setRegras((atual) => (corpo.regras || !atual ? c.regras : atual));
      onCanal?.(c.configurado);
      return true;
    } catch {
      avisar({ texto: "Sem conexão com o servidor.", erro: true });
      return false;
    }
  }

  // Carrega o canal; relê quando muda o número de enviados (envio manual também gasta a vez)
  useEffect(() => {
    atualizarCanal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enviados]);

  // Relógio da contagem regressiva + aviso de disparo interrompido
  useEffect(() => {
    setAgora(Date.now());
    const id = setInterval(() => setAgora(Date.now()), 1000);
    try {
      setEstavaRodando(localStorage.getItem(chaveRodando) === "1");
    } catch {}
    return () => {
      clearInterval(id);
      // sai da página: invalida a fila em andamento (o contador muda de propósito)
      // eslint-disable-next-line react-hooks/exhaustive-deps
      token.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Enquanto envia: tela acesa, aviso ao fechar e marca "estava enviando"
  useEffect(() => {
    if (!rodando) return;
    try {
      localStorage.setItem(chaveRodando, "1");
    } catch {}
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    let trava: any = null;
    const pedirTela = async () => {
      try {
        /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
        trava = await (navigator as any).wakeLock?.request("screen");
      } catch {}
    };
    const aoVoltar = () => document.visibilityState === "visible" && pedirTela();
    const aoFechar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    pedirTela();
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("beforeunload", aoFechar);
    return () => {
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("beforeunload", aoFechar);
      trava?.release?.().catch?.(() => {});
    };
  }, [rodando, chaveRodando]);

  const esperar = (ate: number, meu: number) =>
    new Promise<void>((resolve) => {
      const passo = () => (token.current !== meu || Date.now() >= ate ? resolve() : setTimeout(passo, 400));
      passo();
    });

  function parar(motivo?: Fase) {
    token.current++;
    setRodando(false);
    setFase(motivo || { tipo: "parada" });
    try {
      localStorage.removeItem(chaveRodando);
    } catch {}
  }

  async function rodar(meu: number) {
    const pulados = new Set<string>();
    let falhasSeguidas = 0;
    while (token.current === meu) {
      const item = pendentesRef.current.find((p) => !pulados.has(p.id));
      if (!item) {
        anotar("Fila concluída.");
        return parar({ tipo: "concluida" });
      }
      setFase({ tipo: "enviando", nome: item.nome });
      let r: ResultadoEnvio;
      try {
        r = await enviarRef.current(item.id);
      } catch {
        r = { tipo: "rede" };
      }
      if (token.current !== meu && r.tipo !== "enviado") return;
      switch (r.tipo) {
        case "enviado": {
          falhasSeguidas = 0;
          anotar(`Enviado para ${item.nome}`);
          pulados.add(item.id); // a lista da página tira da fila; isto evita repetir se demorar
          if (token.current !== meu) return;
          const f = r.fila;
          if (f?.proximo_em) {
            const ate = local(f.proximo_em, f.agora) + 1000;
            setFase({ tipo: "esperando", motivo: f.pausa ? "pausa" : "intervalo", ate });
            if (f.pausa) anotar(`Lote de ${f.lote} completo: pausa até ${hora(ate)}`);
            await esperar(ate, meu);
          }
          break;
        }
        case "ja_enviado":
          pulados.add(item.id);
          break;
        case "aguarde": {
          const ate = local(r.liberaEm, r.agora) + 1000;
          setFase({ tipo: "esperando", motivo: r.motivo, ate });
          await esperar(ate, meu);
          break;
        }
        case "falhou":
          pulados.add(item.id);
          if (r.bloqueio) {
            anotar(`Não enviou para ${item.nome}: ${r.detalhe}`, true);
            return parar({ tipo: "erro", texto: `Parei por segurança: o WhatsApp sinalizou restrição ("${r.detalhe}"). Espere algumas horas antes de continuar.` });
          }
          anotar(r.pulado ? `Pulado ${item.nome}: ${r.detalhe}` : `Não enviou para ${item.nome}: ${r.detalhe}`, true);
          // número inexistente é problema do contato: não conta para a parada de segurança
          if (r.invalido) break;
          falhasSeguidas++;
          if (falhasSeguidas >= 3) {
            return parar({
              tipo: "erro",
              texto: `Parei: 3 envios seguidos falharam (último: "${r.detalhe}"). Pode ser o Uazapi: confira antes de continuar. Se não era problema dos contatos, use "Voltar à fila" neles.`,
            });
          }
          break;
        case "rede": {
          const ate = Date.now() + 15_000;
          setFase({ tipo: "sem_internet", ate });
          await esperar(ate, meu); // tenta o mesmo contato de novo; se já tinha ido, volta "ja_enviado"
          break;
        }
        case "parar":
          anotar(r.detalhe, true);
          return parar({ tipo: "erro", texto: r.detalhe });
      }
    }
  }

  function iniciar() {
    const meu = ++token.current;
    setRodando(true);
    setEstavaRodando(false);
    anotar(enviados > 0 ? "Disparo retomado." : "Disparo iniciado.");
    rodar(meu);
  }

  async function salvarUazapi(e: FormEvent) {
    e.preventDefault();
    setMsgCanal({ texto: "Salvando…" });
    if (await atualizarCanal({ servidor: formUazapi.servidor, token: formUazapi.token })) {
      setFormUazapi({ aberto: false, servidor: "", token: "" });
      setMsgCanal({ texto: "Uazapi salvo. Os envios já saem por ele." });
    }
  }

  async function salvarRegras(e: FormEvent) {
    e.preventDefault();
    if (!regras) return;
    setMsgRegras({ texto: "Salvando travas…" });
    if (await atualizarCanal({ regras })) {
      setRegrasAbertas(false);
      setMsgRegras({ texto: "Travas salvas. Valem para todos os disparos deste número." });
    }
  }

  const numero = (k: keyof Regras, rotulo: string) => (
    <input
      className={s.num}
      type="number"
      inputMode="numeric"
      aria-label={rotulo}
      value={regras?.[k] ?? ""}
      onChange={(e) => setRegras((r) => (r ? { ...r, [k]: e.target.value === "" ? 0 : Math.trunc(Number(e.target.value)) } : r))}
    />
  );

  // Espera atual: da fila rodando, ou do que o servidor disse ao carregar
  const sit = canal?.situacao;
  const esperaParada =
    !rodando && sit && !sit.ok && sit.libera_em ? { motivo: sit.motivo as MotivoEspera, ate: local(sit.libera_em, sit.agora) } : null;
  const faltam = pendentes.length;
  const r = canal?.regras;
  const pct = total > 0 ? Math.round((enviados / total) * 100) : 0;

  let status: { texto: string; tom: "ok" | "espera" | "erro" | "neutro" };
  if (!canal?.configurado) status = { texto: "Configure o Uazapi para enviar.", tom: "neutro" };
  else if (fase.tipo === "enviando") status = { texto: `Enviando para ${fase.nome}…`, tom: "ok" };
  else if (fase.tipo === "esperando" && rodando) {
    const falta = fase.ate - agora;
    status =
      fase.motivo === "pausa"
        ? { texto: `Pausa do lote: volta em ${contagem(falta)} (às ${hora(fase.ate)})`, tom: "espera" }
        : fase.motivo === "intervalo"
          ? { texto: `Próxima mensagem em ${contagem(falta)} (intervalo sorteado)`, tom: "espera" }
          : { texto: `${fase.motivo === "fora_do_horario" ? "Fora do horário de envio" : "Limite do dia atingido"}: volta às ${hora(fase.ate)}${falta > 12 * 3600_000 ? " de amanhã" : ""}`, tom: "espera" };
  } else if (fase.tipo === "sem_internet") status = { texto: `Sem conexão. Tentando de novo em ${contagem(fase.ate - agora)}…`, tom: "erro" };
  else if (fase.tipo === "erro") status = { texto: fase.texto, tom: "erro" };
  else if (faltam === 0 && total > 0 && pulados > 0)
    status = {
      texto: `Fila terminou. ${pulados} ${pulados === 1 ? "pulado ficou" : "pulados ficaram"} sem envio: veja o motivo no filtro Pulados.`,
      tom: "neutro",
    };
  else if (faltam === 0 && total > 0) status = { texto: "Tudo enviado ✓", tom: "ok" };
  else if (fase.tipo === "concluida")
    status = {
      texto: `Fila terminou. ${faltam} não ${faltam === 1 ? "foi enviado" : "foram enviados"}: veja o motivo na lista. Corrija ou clique em Pular, e use Continuar para tentar de novo.`,
      tom: "neutro",
    };
  else if (esperaParada && esperaParada.ate > agora)
    status = { texto: `Parado. Próximo envio liberado às ${hora(esperaParada.ate)} (${TEXTO_MOTIVO[esperaParada.motivo] || "trava"}).`, tom: "neutro" };
  else status = { texto: faltam > 0 ? `Parado. ${faltam} na fila.` : vazio, tom: "neutro" };

  return (
    <div className={`${s.raiz} ${tema === "escuro" ? s.escuro : s.claro}`}>
      {!semCanal && (
        <section className={s.caixa}>
          <h2 className={s.titulo}>Número de envio (Uazapi)</h2>
          {canal?.configurado && !formUazapi.aberto ? (
            <p className={s.dica} style={{ margin: 0 }}>
              <span className={`${s.selo} ${s.seloOk}`}>Configurado</span> Servidor <b>{canal.servidor}</b> · token {canal.token}{" "}
              <button type="button" className={s.botaoPequeno} onClick={() => setFormUazapi({ aberto: true, servidor: canal.servidor, token: "" })}>
                Alterar
              </button>
            </p>
          ) : (
            <form className={s.linhaForm} onSubmit={salvarUazapi}>
              <input
                className={s.input}
                type="url"
                placeholder="Link do servidor (ex.: https://suaempresa.uazapi.com)"
                aria-label="Link do servidor do Uazapi"
                value={formUazapi.servidor}
                onChange={(e) => setFormUazapi((f) => ({ ...f, servidor: e.target.value }))}
              />
              <input
                className={s.input}
                type="password"
                autoComplete="off"
                placeholder={canal?.configurado ? "Token (em branco mantém o atual)" : "Token da instância"}
                aria-label="Token da instância do Uazapi"
                value={formUazapi.token}
                onChange={(e) => setFormUazapi((f) => ({ ...f, token: e.target.value }))}
              />
              <button type="submit" className={s.botao}>
                Salvar
              </button>
            </form>
          )}
          {msgCanal && <p className={`${s.dica} ${msgCanal.erro ? s.textoErro : ""}`}>{msgCanal.texto}</p>}
        </section>
      )}

      <section className={s.caixa}>
        <div className={s.cabeca}>
          <h2 className={s.titulo} style={{ margin: 0 }}>
            {titulo}
          </h2>
          {!semCanal && (
            <button type="button" className={s.botaoPequeno} onClick={() => setRegrasAbertas((a) => !a)} disabled={!regras}>
              {regrasAbertas ? "Fechar travas" : "Travas de segurança"}
            </button>
          )}
        </div>

        {r && !regrasAbertas && (
          <p className={s.regrasResumo}>
            {r.intervalo_min}–{r.intervalo_max} s entre mensagens (sorteado) · pausa de {r.pausa_min}–{r.pausa_max} min a cada {r.lote} · até{" "}
            {r.limite_dia} por dia · das {r.hora_inicio}h às {r.hora_fim}h
          </p>
        )}

        {regrasAbertas && regras && (
          <form className={s.regras} onSubmit={salvarRegras}>
            <p>
              Entre uma mensagem e outra: de {numero("intervalo_min", "Intervalo mínimo em segundos")} a{" "}
              {numero("intervalo_max", "Intervalo máximo em segundos")} segundos (sorteado a cada envio)
            </p>
            <p>
              A cada {numero("lote", "Mensagens por lote")} mensagens, pausa de {numero("pausa_min", "Pausa mínima em minutos")} a{" "}
              {numero("pausa_max", "Pausa máxima em minutos")} minutos
            </p>
            <p>No máximo {numero("limite_dia", "Limite de mensagens por dia")} mensagens por dia</p>
            <p>
              Só envia das {numero("hora_inicio", "Hora de início")}h às {numero("hora_fim", "Hora de fim")}h (horário de Maceió)
            </p>
            <div className={s.botoes}>
              <button type="submit" className={s.botao}>
                Salvar travas
              </button>
              <span className={s.dica} style={{ margin: 0 }}>
                Valem para todos os disparos deste número (convite e campanhas).
              </span>
            </div>
          </form>
        )}

        {msgRegras && <p className={`${s.dica} ${msgRegras.erro ? s.textoErro : ""}`} style={{ margin: "0 0 10px" }}>{msgRegras.texto}</p>}

        <div className={`${s.status} ${s["tom_" + status.tom]}`} role="status" aria-live="polite">
          {status.texto}
        </div>

        <div className={s.progresso} aria-label={`${enviados} de ${total} enviados`}>
          <div className={s.barra} style={{ width: `${pct}%` }} />
        </div>
        <div className={s.numeros}>
          <span>
            <b>{enviados}</b> de <b>{total}</b> enviados
          </span>
          {faltam > 0 && (
            <span>
              Faltam <b>{faltam}</b>
              {r ? ` · previsão ~${previsao(faltam, r)}` : ""}
            </span>
          )}
          {sit && (
            <span>
              Hoje: <b>{sit.no_dia ?? 0}</b> de {sit.limite_dia}
            </span>
          )}
        </div>

        <div className={s.botoes}>
          {rodando ? (
            <button type="button" className={s.botao} onClick={() => (anotar("Disparo pausado."), parar())}>
              Pausar disparo
            </button>
          ) : (
            <button type="button" className={`${s.botao} ${s.botaoVerde}`} onClick={iniciar} disabled={!canal?.configurado || faltam === 0 || !!bloqueio}>
              {enviados > 0 || estavaRodando ? `Continuar disparo (${faltam})` : `Iniciar disparo (${faltam})`}
            </button>
          )}
          {bloqueio && !rodando && <span className={`${s.dica} ${s.textoErro}`} style={{ margin: 0 }}>{bloqueio}</span>}
          {estavaRodando && !rodando && faltam > 0 && (
            <span className={s.dica} style={{ margin: 0 }}>
              O disparo foi interrompido (página fechada ou internet). Clique em Continuar: segue de onde parou.
            </span>
          )}
        </div>
        <p className={s.dica}>
          {ajuda ??
            "Envia um por vez, na ordem da lista, só para quem ainda não recebeu (os pulados ficam de fora). Tudo o que sai fica marcado no banco: se a internet cair ou você fechar a página, é só voltar e clicar em Continuar. Deixe esta aba aberta enquanto envia."}
        </p>

        {log.length > 0 && (
          <ul className={s.log}>
            {log.map((x) => (
              <li key={x.ms + x.texto} className={x.erro ? s.textoErro : undefined}>
                <span>{hora(x.ms)}</span> {x.texto}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
