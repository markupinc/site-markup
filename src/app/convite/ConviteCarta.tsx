"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { EVENTO } from "./evento";
import { formatarZap, limparTexto, mascaraZap, normalizarZap, primeiroNome, soDigitos, supabaseConfigurado } from "./util";
import { Logo, Selo } from "./visual";
import s from "./convite.module.css";

const CHAVE_LOCAL = `markup_${EVENTO.evento_id}`;

const MSG = {
  nome: "Escreva seu nome e sobrenome.",
  whatsapp: "Confira o WhatsApp: DDD + número.",
  imobiliaria: "Diga onde você atua (ou escreva “autônomo”).",
  inativa: "A confirmação ainda não está ativa. Avise o time Markup.",
  rede: "Não consegui confirmar agora. Confira sua internet e tente de novo.",
};

type Campo = "nome" | "whatsapp" | "imobiliaria";
interface Confirmacao {
  nome: string;
  whatsapp: string; // só dígitos, sem 55
  imobiliaria: string;
  novo: boolean;
}

// 26 pontinhos em posições "aleatórias" fixas (iguais no servidor e no navegador)
const PONTOS = (() => {
  let semente = 7;
  const aleatorio = () => {
    semente = (semente * 9301 + 49297) % 233280;
    return semente / 233280;
  };
  const cores = ["#00AEEF", "#0A0A0A", "#8FDDFB"];
  return Array.from({ length: 26 }, (_, i) => ({
    left: `${(aleatorio() * 100).toFixed(2)}%`,
    top: `${(aleatorio() * 100).toFixed(2)}%`,
    tamanho: `${(3 + aleatorio() * 4).toFixed(1)}px`,
    cor: cores[i % 3],
    duracao: `${(3 + aleatorio() * 4).toFixed(2)}s`,
    atraso: `${(aleatorio() * 5).toFixed(2)}s`,
  }));
})();

// ---------- data, hora e agenda ----------
const TEM_DATA = /^\d{4}-\d{2}-\d{2}$/.test(EVENTO.data);
const TEM_HORA = /^\d{2}:\d{2}$/.test(EVENTO.hora);

function dataDoEvento() {
  const [a, m, d] = EVENTO.data.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d, 12));
  return {
    extenso: new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone: "UTC" }).format(dt),
    semana: new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(dt),
  };
}
// "15/12" a partir de "2026-12-15"
const dataCurta = () => EVENTO.data.split("-").reverse().slice(0, 2).join("/");

const horaLegivel = (hhmm: string) => {
  const [h, m] = hhmm.split(":");
  return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`;
};

/** Início e fim no formato AAAAMMDDTHHMMSS (horário de Maceió); sem fim, início + 3 h. */
function janelaDoEvento() {
  const [a, m, d] = EVENTO.data.split("-").map(Number);
  const [h, mi] = EVENTO.hora.split(":").map(Number);
  const inicio = Date.UTC(a, m - 1, d, h, mi);
  let fim = inicio + 3 * 3600_000;
  if (/^\d{2}:\d{2}$/.test(EVENTO.fim)) {
    const [hf, mf] = EVENTO.fim.split(":").map(Number);
    const f = Date.UTC(a, m - 1, d, hf, mf);
    if (f > inicio) fim = f;
  }
  const fmt = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").slice(0, 15); // 20261218T123000
  return { inicio: fmt(inicio), fim: fmt(fim) };
}

const TITULO_AGENDA = "Premiação de fim de ano Markup";
const DESCRICAO_AGENDA = "Premiação de fim de ano da Markup Incorporações para os corretores parceiros.";

function salvarNaAgenda() {
  const { inicio, fim } = janelaDoEvento();
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios) {
    const esc = (t: string) => t.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1");
    const agora = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Markup Incorporacoes//Convite//PT",
      "CALSCALE:GREGORIAN",
      "BEGIN:VTIMEZONE",
      "TZID:America/Maceio",
      "BEGIN:STANDARD",
      "DTSTART:19700101T000000",
      "TZOFFSETFROM:-0300",
      "TZOFFSETTO:-0300",
      "TZNAME:-03",
      "END:STANDARD",
      "END:VTIMEZONE",
      "BEGIN:VEVENT",
      `UID:${EVENTO.evento_id}@markupincorporacoes.com.br`,
      `DTSTAMP:${agora}`,
      `DTSTART;TZID=America/Maceio:${inicio}`,
      `DTEND;TZID=America/Maceio:${fim}`,
      `SUMMARY:${esc(TITULO_AGENDA)}`,
      `LOCATION:${esc(EVENTO.endereco)}`,
      `DESCRIPTION:${esc(DESCRICAO_AGENDA)}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "almoco-markup.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: TITULO_AGENDA,
    dates: `${inicio}/${fim}`,
    ctz: "America/Maceio",
    location: EVENTO.endereco,
    details: DESCRICAO_AGENDA,
  });
  window.open(`https://calendar.google.com/calendar/render?${q.toString()}`, "_blank", "noopener");
}

const LINK_MAPA = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(EVENTO.endereco)}`;

// Preferência de movimento reduzido (no servidor, considera que não)
const MOVIMENTO_REDUZIDO = "(prefers-reduced-motion: reduce)";
function assinarMovimento(aviso: () => void) {
  const mq = window.matchMedia(MOVIMENTO_REDUZIDO);
  mq.addEventListener("change", aviso);
  return () => mq.removeEventListener("change", aviso);
}

// ---------- página ----------
export default function ConviteCarta({ nome, previa, codigo }: { nome: string; previa: boolean; codigo?: string }) {
  const [etapa, setEtapa] = useState<"envelope" | "carta">("envelope");
  const [fase, setFase] = useState(0); // 1: selo · 2: aba abre · 3: prévia sobe
  const timers = useRef<number[]>([]);
  // Movimento reduzido: nada anima e a carta abre direto
  const reduzido = useSyncExternalStore(assinarMovimento, () => window.matchMedia(MOVIMENTO_REDUZIDO).matches, () => false);
  const naCarta = etapa === "carta" || reduzido;

  useEffect(() => {
    const lista = timers.current;
    return () => lista.forEach((t) => window.clearTimeout(t));
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    if (!naCarta) {
      const antes = html.style.overflow;
      html.style.overflow = "hidden"; // tela do envelope sem rolagem
      return () => {
        html.style.overflow = antes;
      };
    }
    window.scrollTo(0, 0);
  }, [naCarta]);

  function abrir() {
    if (fase > 0) return;
    setFase(1);
    timers.current.push(
      window.setTimeout(() => setFase(2), 650),
      window.setTimeout(() => setFase(3), 1400),
      window.setTimeout(() => setEtapa("carta"), 2450)
    );
  }

  return (
    <div className={s.raiz}>
      {!naCarta ? (
        <Envelope nome={nome || "Corretor Parceiro"} fase={fase} onAbrir={abrir} />
      ) : (
        <Carta nome={nome} previa={previa} codigo={codigo} />
      )}
    </div>
  );
}

function Envelope({ nome, fase, onAbrir }: { nome: string; fase: number; onAbrir: () => void }) {
  const classesFase = [fase >= 1 && s.f1, fase >= 2 && s.f2, fase >= 3 && s.f3].filter(Boolean).join(" ");
  const tamanhoNome = nome.length > 26 ? "clamp(20px, 4.6vw, 28px)" : nome.length > 18 ? "clamp(22px, 5.4vw, 33px)" : "clamp(26px, 6.6vw, 40px)";
  return (
    <main className={`${s.telaEnvelope} ${classesFase}`}>
      <div className={s.pontos} aria-hidden="true">
        {PONTOS.map((p, i) => (
          <span
            key={i}
            style={{ left: p.left, top: p.top, width: p.tamanho, height: p.tamanho, background: p.cor, animationDuration: p.duracao, animationDelay: p.atraso }}
          />
        ))}
      </div>

      <div className={`${s.entra} ${s.d1}`}>
        <Logo largura={132} />
      </div>
      <div className={`${s.entra} ${s.d2}`}>
        <p className={s.rotulo}>Convite · Fim de ano {EVENTO.ano}</p>
      </div>

      <div className={`${s.entra} ${s.d3}`}>
        <div className={s.flutua}>
          <button type="button" className={s.envelope} onClick={onAbrir} aria-label={`Abrir o convite de ${nome}`}>
            <span className={s.fundo} />
            <span className={s.previa}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/convite/simbolo.png" alt="" style={{ width: "22%", height: "auto" }} />
              <span className={s.previaLinha} style={{ width: "58%" }} />
              <span className={s.previaLinha} style={{ width: "38%" }} />
            </span>
            <span className={s.bolso}>
              <svg viewBox="0 0 300 200" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <path d="M0 0 L150 92 L300 0 L300 192 Q300 200 292 200 L8 200 Q0 200 0 192 Z" fill="#0A0A0A" />
                <path d="M0 0 L150 92 L300 0" fill="none" stroke="#8FDDFB" strokeOpacity={0.14} strokeWidth={1} vectorEffect="non-scaling-stroke" />
                <path d="M0 200 L118 104 M300 200 L182 104" fill="none" stroke="#FFFFFF" strokeOpacity={0.07} strokeWidth={1} vectorEffect="non-scaling-stroke" />
              </svg>
              <span className={s.frase}>um obrigado que não cabe numa mensagem.</span>
              <span className={s.nomeEnvelope} style={{ fontSize: tamanhoNome }}>
                {nome}
              </span>
            </span>
            <span className={s.abaSombra}>
              <span className={s.aba} />
            </span>
            <span className={s.selo}>
              <span className={s.seloCorpo}>
                <Selo />
                <span className={s.brilho} />
              </span>
            </span>
          </button>
        </div>
      </div>

      <div className={`${s.entra} ${s.d4}`}>
        <p className={s.dica}>Toque no selo para abrir</p>
      </div>
    </main>
  );
}

function Carta({ nome, previa, codigo }: { nome: string; previa: boolean; codigo?: string }) {
  const nomeCarta = nome || "corretor parceiro";

  return (
    <main className={s.telaCarta}>
      <article className={s.carta}>
        <header className={s.cabecalho}>
          <Logo claro largura={150} />
          <span className={s.fio} />
        </header>

        <Bloco i={0}>
          <p className={`${s.texto} ${s.saudacao}`}>Prezado(a) {nomeCarta},</p>
        </Bloco>
        <Bloco i={1}>
          <p className={s.texto}>
            Antes de o ano acabar, a gente queria parar um instante e dizer uma coisa simples, olhando nos seus olhos:{" "}
            <em className={s.obrigado}>obrigado</em>.
          </p>
        </Bloco>
        <Bloco i={2}>
          <p className={s.texto}>
            O nome Markup já diz o que a gente busca: gerar o maior retorno pra quem caminha com a gente. E este ano deixou muito claro
            quem é essa pessoa.
          </p>
        </Bloco>
        <Bloco i={3}>
          <p className={`${s.texto} ${s.destaque}`}>É você, corretor. O nosso cliente sempre foi você.</p>
        </Bloco>
        <Bloco i={4}>
          <p className={s.texto}>
            Foi você quem acreditou no Salsa Home Resort, no Up Studios Smart Living e no Horizon Trade Center. Quem estudou o produto,
            gravou o vídeo, levou o cliente pra conhecer, refez a simulação mais uma vez e não largou a negociação no meio do caminho.
          </p>
        </Bloco>
        <Bloco i={5}>
          <p className={s.texto}>
            A gente não pensa um empreendimento só pra ele existir. A gente pensa pra que ele seja fácil de apresentar, bom de vender e
            justo com quem vende. Quando você fecha bem, a Markup cumpriu o que promete.
          </p>
        </Bloco>
        <Bloco i={6}>
          <p className={s.texto}>
            Também sabemos o que existe por trás de cada comissão que entra. O plantão de fim de semana. O cliente que sumiu e voltou. A
            ligação atendida tarde da noite. O mês difícil em que você continuou aparecendo. Nada disso passou despercebido.
          </p>
        </Bloco>
        <Bloco i={7}>
          <p className={`${s.texto} ${s.destaque}`}>
            Cada venda sua é a prova de que essa parceria funciona. E ela só funciona porque você está nela.
          </p>
        </Bloco>
        <Bloco i={8}>
          <p className={s.texto}>
            Por isso, queremos fechar o ano do jeito certo: em volta de uma mesa, sem meta, sem tabela e sem pressa. Só a gente, uma boa
            comida e as histórias que este ano rendeu.
          </p>
        </Bloco>
        <Bloco i={9}>
          <CartaoEvento nome={nome} previa={previa} codigo={codigo} />
        </Bloco>
        <Bloco i={10}>
          <p className={s.texto}>
            Esse almoço é seu. Não precisa trazer nada além de você: a mesa está reservada e o seu lugar está guardado.
          </p>
        </Bloco>
        <Bloco i={11}>
          <p className={`${s.texto} ${s.saudacao}`}>
            Esperamos você lá. Obrigado por cada venda deste ano. E se prepare: 2027 vem com ainda mais novidades pra gente construir juntos.
          </p>
        </Bloco>
        <Bloco i={12}>
          <div className={s.assinatura}>
            <span className={s.assinaturaNome}>Markup Incorporações</span>
          </div>
        </Bloco>
        <Bloco i={13}>
          <p className={s.rodape}>{nome ? `Convite pessoal e intransferível de ${nome}` : "Convite pessoal e intransferível"}</p>
        </Bloco>
      </article>
    </main>
  );
}

/** Parágrafo que entra em cascata: cada um 0,2 s depois do anterior. */
function Bloco({ i, children }: { i: number; children: ReactNode }) {
  return (
    <div className={s.bloco} style={{ animationDelay: `${(0.45 + i * 0.2).toFixed(2)}s` }}>
      {children}
    </div>
  );
}

function CartaoEvento({ nome, previa, codigo }: { nome: string; previa: boolean; codigo?: string }) {
  const data = TEM_DATA ? dataDoEvento() : null;
  return (
    <section className={s.cartao} aria-label="Premiação de fim de ano Markup">
      <div className={s.cartaoRotulo}>VOCÊ É NOSSO CONVIDADO</div>
      <h2 className={s.cartaoTitulo}>
        Premiação de fim de ano
        <br />
        Markup
      </h2>
      {TEM_DATA && TEM_HORA && <div className={s.cartaoQuando}>{dataCurta()} · {EVENTO.hora} às {EVENTO.fim || "—"}</div>}

      <div className={s.grade}>
        <div>
          <div className={s.itemRotulo}>ONDE</div>
          <div className={s.itemValor}>{EVENTO.local}</div>
          <div className={s.itemSub}>{EVENTO.bairro}</div>
        </div>
        <div>
          <div className={s.itemRotulo}>QUANDO</div>
          <div className={s.itemValor}>{data ? data.extenso : "A confirmar"}</div>
          {data && <div className={s.itemSub}>{data.semana}</div>}
        </div>
        <div>
          <div className={s.itemRotulo}>HORÁRIO</div>
          <div className={s.itemValor}>{TEM_HORA ? horaLegivel(EVENTO.hora) : "A confirmar"}</div>
          {TEM_HORA && <div className={s.itemSub}>{/^\d{2}:\d{2}$/.test(EVENTO.fim) ? `até ${horaLegivel(EVENTO.fim)}` : "almoço"}</div>}
        </div>
      </div>

      <div className={s.aviso}>
        <div className={s.avisoTitulo}>Convite individual e intransferível</div>
        <div className={s.avisoTexto}>Vale só para você e não pode ser repassado.</div>
      </div>

      <Confirmacao nome={nome} previa={previa} codigo={codigo} />

      <div className={s.acoes}>
        <a className={s.botaoContorno} href={LINK_MAPA} target="_blank" rel="noopener noreferrer">
          Como chegar
        </a>
        {TEM_DATA && TEM_HORA && (
          <button type="button" className={s.botaoContorno} onClick={salvarNaAgenda}>
            Salvar na agenda
          </button>
        )}
      </div>
    </section>
  );
}

function validar(nome: string, whatsapp: string, imobiliaria: string): Campo | null {
  const n = limparTexto(nome);
  if (n.length < 3 || !n.includes(" ")) return "nome";
  const z = normalizarZap(soDigitos(whatsapp));
  if (z.length < 10 || z.length > 11) return "whatsapp";
  if (limparTexto(imobiliaria).length < 2) return "imobiliaria";
  return null;
}

// codigo: vem do link pessoal (/convite/CODIGO) e liga a confirmação ao convite, mesmo com outro número
function Confirmacao({ nome, previa, codigo }: { nome: string; previa: boolean; codigo?: string }) {
  const [campos, setCampos] = useState({ nome, whatsapp: "", imobiliaria: "" });
  const [armadilha, setArmadilha] = useState("");
  const [erro, setErro] = useState<{ campo?: Campo; msg: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [confirmado, setConfirmado] = useState<Confirmacao | null>(null);
  const refs = {
    nome: useRef<HTMLInputElement>(null),
    whatsapp: useRef<HTMLInputElement>(null),
    imobiliaria: useRef<HTMLInputElement>(null),
  };

  // Quem já confirmou neste aparelho vê a carta como confirmada
  useEffect(() => {
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE_LOCAL) || "null");
      if (salvo?.nome && salvo?.whatsapp && salvo?.imobiliaria) {
        const c: Confirmacao = { nome: salvo.nome, whatsapp: salvo.whatsapp, imobiliaria: salvo.imobiliaria, novo: salvo.novo !== false };
        setConfirmado(c);
        setCampos({ nome: c.nome, whatsapp: formatarZap(c.whatsapp), imobiliaria: c.imobiliaria });
      }
    } catch {
      // sem acesso ao localStorage: segue sem lembrar
    }
  }, []);

  function mudar(campo: Campo, valor: string) {
    setCampos((c) => ({ ...c, [campo]: campo === "whatsapp" ? mascaraZap(valor) : valor }));
    if (erro?.campo === campo) setErro(null);
  }

  function mostrarErro(campo: Campo | undefined, msg: string) {
    setErro({ campo, msg });
    if (campo) refs[campo].current?.focus();
  }

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    const falha = validar(campos.nome, campos.whatsapp, campos.imobiliaria);
    if (falha) return mostrarErro(falha, MSG[falha]);

    const dados = {
      nome: limparTexto(campos.nome),
      whatsapp: normalizarZap(soDigitos(campos.whatsapp)),
      imobiliaria: limparTexto(campos.imobiliaria),
    };
    setErro(null);

    // Armadilha de robô preenchida: finge sucesso e não grava nada
    if (armadilha.trim()) {
      setConfirmado({ ...dados, novo: true });
      return;
    }

    setEnviando(true);
    try {
      let novo = true;
      if (previa) {
        await new Promise((r) => setTimeout(r, 700)); // modo prévia: simula e não grava
      } else {
        if (!supabaseConfigurado) return mostrarErro(undefined, MSG.inativa);
        const args = { p_nome: dados.nome, p_whatsapp: dados.whatsapp, p_imobiliaria: dados.imobiliaria, p_evento: EVENTO.evento_id };
        /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
        let { data, error } = await (createClient() as any).rpc("confirmar_presenca", codigo ? { ...args, p_codigo: codigo } : args);
        // Banco ainda sem a versão que aceita o código: confirma só pelo número
        if (codigo && error && (error.code === "PGRST202" || /could not find the function/i.test(String(error.message || "")))) {
          /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
          ({ data, error } = await (createClient() as any).rpc("confirmar_presenca", args));
        }
        if (error) {
          const m = String(error.message || "");
          if (m.includes("nome_invalido")) return mostrarErro("nome", MSG.nome);
          if (m.includes("whatsapp_invalido")) return mostrarErro("whatsapp", MSG.whatsapp);
          if (m.includes("imobiliaria_invalida")) return mostrarErro("imobiliaria", MSG.imobiliaria);
          // função ainda não criada no banco
          if (error.code === "PGRST202" || /could not find the function/i.test(m)) return mostrarErro(undefined, MSG.inativa);
          return mostrarErro(undefined, MSG.rede);
        }
        novo = data?.novo !== false;
      }
      const c: Confirmacao = { ...dados, novo };
      setConfirmado(c);
      if (!previa) {
        try {
          localStorage.setItem(CHAVE_LOCAL, JSON.stringify({ ...c, em: new Date().toISOString() }));
        } catch {
          // sem localStorage: só não lembra no próximo acesso
        }
      }
    } catch {
      mostrarErro(undefined, MSG.rede);
    } finally {
      setEnviando(false);
    }
  }

  if (confirmado) {
    const primeiro = primeiroNome(confirmado.nome);
    return (
      <div className={s.formArea}>
        <div className={s.sucesso} role="status">
          <div className={s.check} aria-hidden="true">
            ✓
          </div>
          <div className={s.sucessoTitulo}>PRESENÇA CONFIRMADA</div>
          <p className={s.sucessoFrase}>
            {confirmado.novo ? `Obrigado, ${primeiro}.` : `Dados atualizados, ${primeiro}.`} O seu lugar está guardado.
          </p>
          <p className={s.sucessoDados}>
            {confirmado.nome} · {formatarZap(confirmado.whatsapp)} · {confirmado.imobiliaria}
          </p>
          <button
            type="button"
            className={s.linkCorrigir}
            onClick={() => {
              setCampos({ nome: confirmado.nome, whatsapp: formatarZap(confirmado.whatsapp), imobiliaria: confirmado.imobiliaria });
              setConfirmado(null);
            }}
          >
            Corrigir meus dados
          </button>
        </div>
      </div>
    );
  }

  const classe = (c: Campo) => (erro?.campo === c ? s.invalido : undefined);
  return (
    <form className={s.formArea} onSubmit={confirmar} noValidate>
      <div className={s.formTitulo}>CONFIRME SUA PRESENÇA</div>

      <div className={s.campo}>
        <label htmlFor="convite-nome">Nome completo</label>
        <input
          ref={refs.nome}
          id="convite-nome"
          name="nome"
          autoComplete="name"
          maxLength={80}
          placeholder="Seu nome e sobrenome"
          value={campos.nome}
          onChange={(e) => mudar("nome", e.target.value)}
          className={classe("nome")}
          aria-invalid={erro?.campo === "nome"}
        />
      </div>
      <div className={s.campo}>
        <label htmlFor="convite-whatsapp">WhatsApp</label>
        <input
          ref={refs.whatsapp}
          id="convite-whatsapp"
          name="whatsapp"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="(82) 9 9999-9999"
          value={campos.whatsapp}
          onChange={(e) => mudar("whatsapp", e.target.value)}
          className={classe("whatsapp")}
          aria-invalid={erro?.campo === "whatsapp"}
        />
      </div>
      <div className={s.campo}>
        <label htmlFor="convite-imobiliaria">Imobiliária</label>
        <input
          ref={refs.imobiliaria}
          id="convite-imobiliaria"
          name="imobiliaria"
          maxLength={80}
          placeholder="Onde você atua (ou “autônomo”)"
          value={campos.imobiliaria}
          onChange={(e) => mudar("imobiliaria", e.target.value)}
          className={classe("imobiliaria")}
          aria-invalid={erro?.campo === "imobiliaria"}
        />
      </div>

      {/* Armadilha para robôs: fora da tela, pessoas não preenchem */}
      <div className={s.armadilha} aria-hidden="true">
        <label htmlFor="convite-site">Site</label>
        <input id="convite-site" name="site" tabIndex={-1} autoComplete="off" value={armadilha} onChange={(e) => setArmadilha(e.target.value)} />
      </div>

      <button type="submit" className={s.botao} disabled={enviando}>
        {enviando ? "Confirmando…" : "Confirmar minha presença"}
      </button>
      {erro && (
        <p className={s.erro} role="alert">
          {erro.msg}
        </p>
      )}
    </form>
  );
}
