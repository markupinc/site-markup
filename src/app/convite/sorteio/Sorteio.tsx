"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { EVENTO } from "../evento";
import { Logo } from "../visual";
import { limparTexto, supabaseConfigurado } from "../util";
import s from "./sorteio.module.css";

/*
 * Tela de sorteio para a TV do evento: rolo gigante com os nomes passando rápido e freando até
 * parar no ganhador. O ganhador é escolhido com crypto.getRandomValues ANTES do giro (sorteio
 * justo); a animação só mostra o resultado. Ganhadores ficam salvos neste navegador.
 * Atalhos: Espaço/Enter sorteia (ou fecha o resultado), F liga a tela cheia.
 */

type Pessoa = { id: string; nome: string; detalhe?: string };
type Fonte = "convidados" | "confirmados";
type Ganhador = { id: string; nome: string; detalhe?: string; em: string };
type Ajustes = { fonte: Fonte; duracao: number; som: boolean; musica: boolean; tirarGanhadores: boolean };
type Salvo = { ganhadores: Ganhador[]; fora: string[]; extras: Pessoa[]; ajustes: Ajustes };
type Fase = "parado" | "girando" | "revelando" | "ganhou";

const CHAVE_SENHA = "markup_lista_senha"; // a mesma da /convite/lista e /convite/envio
const CHAVE_SALVO = "markup_sorteio_v1";
const DURACOES = [
  { s: 15, rotulo: "15 s" },
  { s: 20, rotulo: "20 s" },
  { s: 30, rotulo: "30 s" },
];
const AJUSTES_PADRAO: Ajustes = { fonte: "convidados", duracao: 20, som: true, musica: true, tirarGanhadores: true };
const CORRIDA = 0.25; // primeira parte do giro em velocidade máxima, o resto freando
const SALVO_VAZIO: Salvo = { ganhadores: [], fora: [], extras: [], ajustes: AJUSTES_PADRAO };
const NOMES_PREVIA = [
  "Ana Beatriz Costa", "Bruno Henrique Lima", "Carla Menezes", "Daniel Albuquerque", "Eduarda Ramos",
  "Fábio Nogueira", "Gabriela Torres", "Heitor Cavalcante", "Isabela Moura", "João Pedro Farias",
  "Karina Lopes", "Lucas Amorim", "Mariana Teixeira", "Nicolas Barros", "Olívia Rocha",
  "Pedro Lucena", "Quésia Duarte", "Rafael Siqueira", "Sabrina Melo", "Tiago Moura",
  "Úrsula Vieira", "Vinícius Prado", "Wesley Tavares", "Yasmin Correia", "Zeca Andrade",
  "Alice Monteiro", "Bernardo Pinto", "Cecília Araújo", "Diego Fontes", "Elisa Brandão",
];
const QTD_LINHAS = 8; // linhas desenhadas no rolo (a do meio é a do ganhador)
const DERIVA = 0.8; // nomes por segundo com o rolo parado, só para a TV ter movimento

// ---------- sorteio justo ----------
/** Inteiro uniforme em [0, n), sem viés de módulo. */
function aleatorio(n: number): number {
  const limite = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= limite);
  return buf[0] % n;
}
function embaralhar<T>(lista: T[]): T[] {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) {
    const j = aleatorio(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const mod = (a: number, n: number) => ((a % n) + n) % n;

// ---------- som (Web Audio, sem arquivos) ----------
class Som {
  private ctx: AudioContext | null = null;
  ligado = true;
  private pronto(): AudioContext | null {
    if (!this.ligado) return null;
    if (!this.ctx) {
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      const C = window.AudioContext || (window as any).webkitAudioContext;
      if (!C) return null;
      this.ctx = new C();
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }
  /** Chamar no clique: o navegador só libera o áudio depois de um gesto. */
  acordar() {
    this.pronto();
  }
  private nota(freq: number, inicio: number, dur: number, volume: number, tipo: OscillatorType) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = tipo;
    o.frequency.setValueAtTime(freq, inicio);
    g.gain.setValueAtTime(0.0001, inicio);
    g.gain.exponentialRampToValueAtTime(volume, inicio + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, inicio + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(inicio);
    o.stop(inicio + dur + 0.02);
  }
  /** Clique de catraca a cada nome que passa: mais agudo e baixo quando rápido, seco quando devagar. */
  tique(velocidade: number) {
    const ctx = this.pronto();
    if (!ctx) return;
    const rapido = Math.min(velocidade, 80) / 80;
    this.nota(650 + rapido * 700, ctx.currentTime, 0.045, 0.05 + (1 - rapido) * 0.11, "triangle");
  }
  /** Fanfarra de vitória: arpejo subindo e acorde final. */
  fanfarra() {
    const ctx = this.pronto();
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    const arpejo = [523.25, 659.25, 783.99, 1046.5];
    arpejo.forEach((f, i) => {
      this.nota(f, t + i * 0.1, 0.22, 0.12, "square");
      this.nota(f, t + i * 0.1, 0.3, 0.1, "triangle");
    });
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f) => this.nota(f, t + 0.45, 1.8, 0.07, "triangle"));
    [261.63, 130.81].forEach((f) => this.nota(f, t + 0.45, 1.8, 0.09, "sine"));
  }

  // ---- música de suspense (toda sintetizada) ----
  private ruidoBuf: AudioBuffer | null = null;
  private ruido(ctx: AudioContext): AudioBuffer {
    if (!this.ruidoBuf) {
      const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.ruidoBuf = b;
    }
    return this.ruidoBuf;
  }
  /** Batida grave de coração (bumbo curto com o tom caindo). */
  private batida(ctx: AudioContext, t: number, destino: AudioNode, volume: number) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g);
    g.connect(destino);
    o.start(t);
    o.stop(t + 0.25);
  }
  /** Toque de caixa (ruído filtrado) para o rufar. */
  private caixa(ctx: AudioContext, t: number, destino: AudioNode, volume: number) {
    const src = ctx.createBufferSource();
    src.buffer = this.ruido(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1900;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    src.connect(bp);
    bp.connect(g);
    g.connect(destino);
    src.start(t, Math.random() * 0.8, 0.09);
  }
  /**
   * Trilha de suspense do tamanho exato do giro: drone grave que sobe e abre,
   * coração que acelera e rufar de tambor crescendo até o nome parar.
   */
  suspense(duracaoS: number) {
    const ctx = this.pronto();
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.03;
    const fim = t0 + duracaoS;
    const saida = ctx.createGain();
    saida.gain.value = 1;
    saida.connect(ctx.destination);

    // Drone: cordas graves desafinadas, filtro abrindo e tom subindo ~2 semitons
    const filtro = ctx.createBiquadFilter();
    filtro.type = "lowpass";
    filtro.Q.value = 5;
    filtro.frequency.setValueAtTime(160, t0);
    filtro.frequency.exponentialRampToValueAtTime(2400, fim);
    const gd = ctx.createGain();
    gd.gain.setValueAtTime(0.0001, t0);
    gd.gain.exponentialRampToValueAtTime(0.05, t0 + 1.5);
    gd.gain.linearRampToValueAtTime(0.1, fim);
    gd.gain.exponentialRampToValueAtTime(0.0001, fim + 0.3);
    filtro.connect(gd);
    gd.connect(saida);
    for (const [f, det] of [[55, 0], [55, 9], [82.41, -6], [110, 4], [116.54, -3]]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.detune.value = det;
      o.frequency.setValueAtTime(f, t0);
      o.frequency.linearRampToValueAtTime(f * 1.122, fim);
      o.connect(filtro);
      o.start(t0);
      o.stop(fim + 0.35);
    }

    // Coração: "tum-tum" cada vez mais rápido e mais forte
    let t = t0 + 0.4;
    let intervalo = 1.05;
    while (t < fim - 0.35) {
      const prog = (t - t0) / duracaoS;
      this.batida(ctx, t, saida, 0.25 + prog * 0.3);
      this.batida(ctx, t + 0.17, saida, 0.16 + prog * 0.2);
      t += intervalo;
      intervalo = Math.max(0.4, intervalo * 0.95);
    }

    // Rufar: começa na metade do giro, baixinho, e cresce até o fim
    const inicioRufo = t0 + duracaoS * 0.45;
    for (let h = inicioRufo; h < fim; h += 1 / 17) {
      const prog = (h - inicioRufo) / (fim - inicioRufo);
      this.caixa(ctx, h + (Math.random() - 0.5) * 0.008, saida, 0.012 + prog * prog * 0.13);
    }
  }
  /** Prato na hora em que o nome para. */
  prato() {
    const ctx = this.pronto();
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    const src = ctx.createBufferSource();
    src.buffer = this.ruido(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 4500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    src.connect(hp);
    hp.connect(g);
    g.connect(ctx.destination);
    src.start(t, 0, 1);
    this.batida(ctx, t, ctx.destination, 0.6);
  }
}

// ---------- rolo ----------
type Giro = { indice: number; duracaoS: number; comSom: boolean; aoParar: () => void };
type RoloApi = { girar: (g: Giro) => void };

/**
 * O rolo desenha só as linhas visíveis e atualiza o DOM direto a cada quadro (sem re-render),
 * para ficar liso a 60 fps mesmo com centenas de nomes.
 */
function Rolo({ nomes, derivando, api, som }: { nomes: string[]; derivando: boolean; api: React.RefObject<RoloApi | null>; som: Som }) {
  const janela = useRef<HTMLDivElement>(null);
  const linhas = useRef<(HTMLDivElement | null)[]>([]);
  const pos = useRef(0);
  const giro = useRef<{ inicio: number; p0: number; alvo: number; dur: number; comSom: boolean; aoParar: () => void } | null>(null);
  const nomesRef = useRef(nomes);
  const derivandoRef = useRef(derivando);

  useEffect(() => {
    nomesRef.current = nomes;
    if (!giro.current) pos.current = 0;
  }, [nomes]);
  useEffect(() => {
    derivandoRef.current = derivando;
  }, [derivando]);

  useImperativeHandle(
    api,
    () => ({
      girar({ indice, duracaoS, comSom, aoParar }) {
        const total = nomesRef.current.length;
        if (!total) return;
        const p0 = pos.current;
        // Passa no mínimo ~20 nomes por segundo de giro e para exatamente no sorteado
        const base = Math.ceil(p0) + Math.round(duracaoS * 20);
        const alvo = base + mod(indice - base, total);
        giro.current = { inicio: performance.now(), p0, alvo, dur: duracaoS * 1000, comSom, aoParar };
      },
    }),
    []
  );

  useEffect(() => {
    let raf = 0;
    let antes = performance.now();
    let ultimo = Math.round(pos.current);
    const quadro = (agora: number) => {
      const dt = Math.min(0.1, (agora - antes) / 1000);
      antes = agora;
      const g = giro.current;
      let vel = 0;
      if (g) {
        const x = Math.min(1, (agora - g.inicio) / g.dur);
        const S = g.alvo - g.p0;
        // Corre no máximo por 25% do tempo e depois freia (cúbico) até parar: os últimos nomes passam um a um.
        // Distância = v·a·D + v·(1−a)·D/3  →  v = S / (D·(a + (1−a)/3))
        const D = g.dur / 1000;
        const v = S / (D * (CORRIDA + (1 - CORRIDA) / 3));
        const t = x * D;
        if (t < CORRIDA * D) {
          pos.current = g.p0 + v * t;
          vel = v;
        } else {
          const Tb = (1 - CORRIDA) * D;
          const u = (t - CORRIDA * D) / Tb;
          pos.current = g.p0 + v * CORRIDA * D + ((v * Tb) / 3) * (1 - Math.pow(1 - u, 3));
          vel = v * Math.pow(1 - u, 2);
        }
        if (x >= 1) {
          pos.current = g.alvo;
          giro.current = null;
          g.aoParar();
        }
      } else if (derivandoRef.current) {
        pos.current += DERIVA * dt;
        vel = DERIVA;
      }
      const p = pos.current;
      const idx = Math.round(p);
      if (idx !== ultimo) {
        ultimo = idx;
        if (g?.comSom) som.tique(vel);
      }
      const lista = nomesRef.current;
      const base = Math.floor(p);
      linhas.current.forEach((el, i) => {
        if (!el) return;
        const k = base + i - (QTD_LINHAS / 2 - 1);
        const d = p - k; // negativo = acima do centro; os nomes descem como num caça-níquel
        const dist = Math.abs(d);
        const texto = lista.length ? lista[mod(k, lista.length)] : "";
        if (el.textContent !== texto) el.textContent = texto;
        el.style.transform = `translateY(calc(${d.toFixed(4)} * var(--linha) - 50%)) scale(${(1 - Math.min(dist, 3) * 0.13).toFixed(4)})`;
        el.style.opacity = String(Math.max(0, 1 - dist * 0.34).toFixed(3));
        const centro = dist < 0.5 ? "1" : "0";
        if (el.dataset.centro !== centro) el.dataset.centro = centro;
      });
      if (janela.current) {
        const borrao = vel > 10 ? Math.min(4, (vel - 10) / 14) : 0;
        janela.current.style.filter = borrao ? `blur(${borrao.toFixed(2)}px)` : "";
      }
      raf = requestAnimationFrame(quadro);
    };
    raf = requestAnimationFrame(quadro);
    return () => cancelAnimationFrame(raf);
  }, [som]);

  return (
    <div className={s.rolo} ref={janela} aria-hidden="true">
      {Array.from({ length: QTD_LINHAS }, (_, i) => (
        <div
          key={i}
          className={s.linhaNome}
          ref={(el) => {
            linhas.current[i] = el;
          }}
        />
      ))}
    </div>
  );
}

// ---------- confete ----------
type Papel = { x: number; y: number; vx: number; vy: number; giro: number; vgiro: number; w: number; h: number; cor: string; vida: number };
const CORES = ["#00aeef", "#8fddfb", "#ffffff", "#f5c542", "#22bdf5", "#ffd36e"];

/** Desenha o confete até o último papel sair da tela. */
function animarConfete(c: HTMLCanvasElement, papeis: { current: Papel[] }, aoAcabar: () => void) {
  const passo = () => {
    const ctx = c.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== innerWidth * dpr) {
      c.width = innerWidth * dpr;
      c.height = innerHeight * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    papeis.current = papeis.current.filter((p) => p.y < innerHeight + 40 && p.vida > 0);
    for (const p of papeis.current) {
      p.vy += 0.16;
      p.vx *= 0.992;
      p.vy *= 0.992;
      p.x += p.vx;
      p.y += p.vy;
      p.giro += p.vgiro;
      p.vida -= 1;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.giro);
      ctx.scale(1, Math.cos(p.giro * 1.7)); // papel virando no ar
      ctx.fillStyle = p.cor;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (papeis.current.length) requestAnimationFrame(passo);
    else aoAcabar();
  };
  requestAnimationFrame(passo);
}

function useConfete() {
  const tela = useRef<HTMLCanvasElement>(null);
  const papeis = useRef<Papel[]>([]);
  const rodando = useRef(false);

  const soltar = useCallback(() => {
    const W = innerWidth;
    const H = innerHeight;
    const novo = (x: number, y: number, ang: number, forca: number): Papel => ({
      x,
      y,
      vx: Math.cos(ang) * forca,
      vy: Math.sin(ang) * forca,
      giro: Math.random() * Math.PI,
      vgiro: (Math.random() - 0.5) * 0.35,
      w: 8 + Math.random() * 9,
      h: 5 + Math.random() * 6,
      cor: CORES[Math.floor(Math.random() * CORES.length)],
      vida: 420 + Math.random() * 200,
    });
    // Dois canhões nos cantos de baixo + chuva de cima
    for (let i = 0; i < 160; i++) {
      papeis.current.push(novo(0, H, -Math.PI / 2 + 0.15 + Math.random() * 0.55, 14 + Math.random() * 13));
      papeis.current.push(novo(W, H, -Math.PI / 2 - 0.15 - Math.random() * 0.55, 14 + Math.random() * 13));
    }
    for (let i = 0; i < 120; i++) papeis.current.push(novo(Math.random() * W, -20 - Math.random() * H * 0.5, Math.PI / 2, 1 + Math.random() * 3));
    if (!rodando.current && tela.current) {
      rodando.current = true;
      animarConfete(tela.current, papeis, () => {
        rodando.current = false;
      });
    }
  }, []);

  /** Some com o confete na hora (ganhador ausente: não é para festejar). */
  const limpar = useCallback(() => {
    papeis.current = [];
  }, []);

  return { tela, soltar, limpar };
}

// ---------- dados ----------
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
async function rpc(funcao: string, args: Record<string, unknown>): Promise<any> {
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  const { data, error } = await (createClient() as any).rpc(funcao, { ...args, p_evento: EVENTO.evento_id });
  if (error) throw new Error(String(error.message || "erro"));
  return data;
}

function lerSalvo(): Salvo {
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE_SALVO) || "null");
    if (!bruto || typeof bruto !== "object") return SALVO_VAZIO;
    return {
      ganhadores: Array.isArray(bruto.ganhadores) ? bruto.ganhadores : [],
      fora: Array.isArray(bruto.fora) ? bruto.fora : [],
      extras: Array.isArray(bruto.extras) ? bruto.extras : [],
      ajustes: (() => {
        const a: Ajustes = { ...AJUSTES_PADRAO, ...(bruto.ajustes || {}) };
        // Durações antigas (6/10 s) viram o padrão novo
        if (!DURACOES.some((d) => d.s === a.duracao)) a.duracao = AJUSTES_PADRAO.duracao;
        return a;
      })(),
    };
  } catch {
    return SALVO_VAZIO;
  }
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

// ---------- página ----------
export default function Sorteio({ previa }: { previa: boolean }) {
  const [senha, setSenha] = useState("");
  const [entrou, setEntrou] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [convidados, setConvidados] = useState<Pessoa[]>([]);
  const [confirmados, setConfirmados] = useState<Pessoa[]>([]);
  const [salvo, setSalvo] = useState<Salvo>(SALVO_VAZIO);
  const [salvoPronto, setSalvoPronto] = useState(false);
  const [fase, setFase] = useState<Fase>("parado");
  const [ganhador, setGanhador] = useState<Ganhador | null>(null);
  const [baralho, setBaralho] = useState<Pessoa[]>([]);
  const [painel, setPainel] = useState(false);
  const [ocioso, setOcioso] = useState(false);
  const [busca, setBusca] = useState("");
  const [nomeExtra, setNomeExtra] = useState("");

  const somRef = useRef<Som | null>(null);
  if (!somRef.current) somRef.current = new Som();
  const som = somRef.current;
  const api = useRef<RoloApi | null>(null);
  const { tela, soltar, limpar } = useConfete();
  const segundaLeva = useRef(0);
  const { ajustes, ganhadores, fora, extras } = salvo;
  som.ligado = ajustes.som;

  // ---- carregar ----
  const carregar = useCallback(
    async (comSenha: string) => {
      setCarregando(true);
      setErro("");
      try {
        if (previa) {
          const lista = NOMES_PREVIA.map((nome, i) => ({ id: `p${i}`, nome }));
          setConvidados(lista);
          setConfirmados(lista.slice(0, 18).map((p) => ({ ...p, detalhe: "Imobiliária Exemplo" })));
          setEntrou(true);
          return;
        }
        if (!supabaseConfigurado) {
          setErro("Supabase não configurado.");
          return;
        }
        const [lista, confs] = await Promise.all([
          rpc("listar_convidados", { p_senha: comSenha }),
          rpc("listar_confirmacoes", { p_senha: comSenha }),
        ]);
        try {
          sessionStorage.setItem(CHAVE_SENHA, comSenha);
        } catch {}
        setConvidados(
          ((lista || []) as { codigo: string; nome: string }[])
            .map((c) => ({ id: c.codigo, nome: limparTexto(c.nome || "") }))
            .filter((p) => p.nome)
        );
        setConfirmados(
          ((confs || []) as { nome: string; whatsapp: string; imobiliaria: string }[])
            .map((c) => ({ id: `conf-${c.whatsapp}`, nome: limparTexto(c.nome || ""), detalhe: limparTexto(c.imobiliaria || "") }))
            .filter((p) => p.nome)
        );
        setEntrou(true);
      } catch (e) {
        if (String((e as Error).message).includes("senha_incorreta")) {
          try {
            sessionStorage.removeItem(CHAVE_SENHA);
          } catch {}
          setEntrou(false);
          setErro("Senha incorreta.");
        } else setErro("Não consegui carregar a lista. Confira a internet e tente de novo.");
      } finally {
        setCarregando(false);
      }
    },
    [previa]
  );

  useEffect(() => {
    setSalvo(lerSalvo());
    setSalvoPronto(true);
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

  useEffect(() => {
    if (!salvoPronto) return;
    try {
      localStorage.setItem(CHAVE_SALVO, JSON.stringify(salvo));
    } catch {}
  }, [salvo, salvoPronto]);

  // ---- quem participa ----
  const base = ajustes.fonte === "convidados" ? convidados : confirmados;
  const todos = useMemo(() => [...base, ...extras], [base, extras]);
  const idsGanhadores = useMemo(() => new Set(ganhadores.map((g) => g.id)), [ganhadores]);
  const participantes = useMemo(() => {
    const foraSet = new Set(fora);
    const vistos = new Set<string>();
    return todos.filter((p) => {
      if (vistos.has(p.id) || foraSet.has(p.id)) return false;
      if (ajustes.tirarGanhadores && idsGanhadores.has(p.id)) return false;
      vistos.add(p.id);
      return true;
    });
  }, [todos, fora, idsGanhadores, ajustes.tirarGanhadores]);
  const chaveParticipantes = participantes.map((p) => p.id).join("|");

  // Embaralha o rolo quando muda quem participa (só com o rolo parado: nunca troca no meio do giro)
  useEffect(() => {
    if (fase !== "parado") return;
    setBaralho(embaralhar(participantes));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveParticipantes, fase]);
  const nomesRolo = useMemo(() => baralho.map((p) => p.nome), [baralho]);

  // ---- sortear ----
  const sortear = useCallback(() => {
    if (fase !== "parado" || !baralho.length || !api.current) return;
    som.acordar();
    // Baralho é uma permutação de quem participa: índice uniforme = pessoa uniforme
    const indice = aleatorio(baralho.length);
    const escolhido = baralho[indice];
    setPainel(false);
    setFase("girando");
    if (ajustes.som && ajustes.musica) som.suspense(ajustes.duracao);
    api.current.girar({
      indice,
      duracaoS: ajustes.duracao,
      comSom: ajustes.som,
      aoParar: () => {
        if (ajustes.som && ajustes.musica) som.prato();
        setFase("revelando");
        window.setTimeout(() => {
          const g: Ganhador = { id: escolhido.id, nome: escolhido.nome, detalhe: escolhido.detalhe, em: new Date().toISOString() };
          setGanhador(g);
          setSalvo((st) => ({ ...st, ganhadores: [...st.ganhadores, g] }));
          setFase("ganhou");
          soltar();
          som.fanfarra();
          segundaLeva.current = window.setTimeout(soltar, 1400);
        }, 1100);
      },
    });
  }, [fase, baralho, ajustes.duracao, ajustes.som, ajustes.musica, som, soltar]);

  const proximo = useCallback(() => {
    if (fase !== "ganhou") return;
    setGanhador(null);
    setFase("parado");
  }, [fase]);

  /** Ganhador não está no evento: desfaz o prêmio, tira do sorteio e volta para sortear de novo. */
  function ausente(e: React.MouseEvent) {
    e.stopPropagation();
    if (!ganhador) return;
    const g = ganhador;
    setSalvo((st) => ({
      ...st,
      ganhadores: st.ganhadores.filter((x) => !(x.id === g.id && x.em === g.em)),
      fora: st.fora.includes(g.id) ? st.fora : [...st.fora, g.id],
    }));
    window.clearTimeout(segundaLeva.current);
    limpar();
    setGanhador(null);
    setFase("parado");
  }

  function telaCheia() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  }

  // ---- teclado ----
  useEffect(() => {
    if (!entrou) return;
    const tecla = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      if (alvo.closest("input, textarea, select")) return;
      if (e.key === " " || e.key === "Enter") {
        if (alvo.closest("button")) return; // o próprio botão já trata
        e.preventDefault();
        if (fase === "parado") sortear();
        else if (fase === "ganhou") proximo();
      } else if (e.key === "f" || e.key === "F") telaCheia();
      else if (e.key === "Escape" && fase === "ganhou") proximo();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [entrou, fase, sortear, proximo]);

  // ---- esconde controles e cursor quando o mouse fica parado (TV) ----
  useEffect(() => {
    if (!entrou) return;
    let t = 0;
    const mexeu = () => {
      setOcioso(false);
      window.clearTimeout(t);
      t = window.setTimeout(() => setOcioso(true), 2500);
    };
    mexeu();
    window.addEventListener("mousemove", mexeu);
    window.addEventListener("keydown", mexeu);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("mousemove", mexeu);
      window.removeEventListener("keydown", mexeu);
    };
  }, [entrou]);

  // ---- ajustes ----
  const mudarAjuste = <K extends keyof Ajustes>(k: K, v: Ajustes[K]) => setSalvo((st) => ({ ...st, ajustes: { ...st.ajustes, [k]: v } }));
  const alternarFora = (id: string) =>
    setSalvo((st) => ({ ...st, fora: st.fora.includes(id) ? st.fora.filter((x) => x !== id) : [...st.fora, id] }));
  const devolver = (g: Ganhador) => setSalvo((st) => ({ ...st, ganhadores: st.ganhadores.filter((x) => x !== g) }));
  function zerar() {
    if (!window.confirm("Zerar o sorteio? Apaga a lista de ganhadores e todo mundo volta a participar.")) return;
    setSalvo((st) => ({ ...st, ganhadores: [], fora: [] }));
  }
  function adicionarExtra() {
    const nome = limparTexto(nomeExtra);
    if (nome.length < 2) return;
    setSalvo((st) => ({ ...st, extras: [...st.extras, { id: `extra-${Date.now()}`, nome: nome.slice(0, 80) }] }));
    setNomeExtra("");
  }
  const removerExtra = (id: string) => setSalvo((st) => ({ ...st, extras: st.extras.filter((x) => x.id !== id) }));

  const buscaNorm = busca.trim().toLowerCase();
  const listaPainel = buscaNorm ? todos.filter((p) => p.nome.toLowerCase().includes(buscaNorm)) : todos;

  // ---------- entrada ----------
  if (!entrou) {
    return (
      <main className={s.palco} data-fase="parado">
        <div className={s.fundo} aria-hidden="true" />
        <form
          className={s.entrada}
          onSubmit={(e) => {
            e.preventDefault();
            if (senha) carregar(senha);
          }}
        >
          <Logo claro largura={170} />
          <h1 className={s.entradaTitulo}>Sorteio</h1>
          <p className={s.entradaTexto}>Use a mesma senha da lista de confirmações.</p>
          <input
            className={s.entradaInput}
            type="password"
            placeholder="Senha"
            aria-label="Senha"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            autoFocus
          />
          <button className={s.botaoEntrar} type="submit" disabled={carregando || !senha}>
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

  // ---------- palco ----------
  const numeroSorteio = ganhadores.length;
  return (
    <main className={`${s.palco} ${ocioso && !painel ? s.ocioso : ""}`} data-fase={fase}>
      <div className={s.fundo} aria-hidden="true" />
      <div className={s.raios} aria-hidden="true" />

      <header className={s.topo}>
        <Logo claro largura={150} />
        <div className={s.topoTexto}>
          <div className={s.topoRotulo}>Premiação de fim de ano Markup {EVENTO.ano}</div>
          <div className={s.topoTitulo}>Sorteio</div>
        </div>
      </header>

      <section className={s.maquina}>
        <Luzes />
        <div className={s.janela}>
          <div className={s.faixa} aria-hidden="true">
            <span className={`${s.seta} ${s.setaEsq}`} />
            <span className={`${s.seta} ${s.setaDir}`} />
          </div>
          <Rolo nomes={nomesRolo} derivando={fase === "parado"} api={api} som={som} />
          {!baralho.length && <div className={s.vazio}>Ninguém para sortear. Abra os ajustes.</div>}
        </div>
        <Luzes />
      </section>

      <footer className={s.rodape}>
        {fase === "parado" && (
          <>
            <button type="button" className={s.botaoSortear} onClick={sortear} disabled={!baralho.length}>
              Sortear
            </button>
            <div className={s.contagem}>
              {participantes.length} {participantes.length === 1 ? "pessoa participando" : "pessoas participando"} · aperte espaço
            </div>
          </>
        )}
        {(fase === "girando" || fase === "revelando") && <div className={s.sorteando}>Sorteando…</div>}
      </footer>

      {ganhadores.length > 0 && fase !== "ganhou" && (
        <aside className={s.jaSorteados} aria-label="Já sorteados">
          <span className={s.jaRotulo}>Já sorteados</span>
          {ganhadores.slice(-5).map((g, i) => (
            <span key={`${g.id}-${g.em}`} className={s.chip}>
              {ganhadores.length - Math.min(5, ganhadores.length) + i + 1}º {g.nome}
            </span>
          ))}
        </aside>
      )}

      {fase === "ganhou" && ganhador && (
        <div className={s.vitoria} onClick={proximo}>
          <div className={s.flash} aria-hidden="true" />
          <div className={s.vitoriaRaios} aria-hidden="true" />
          <div className={s.cartao} role="status" aria-live="assertive">
            <div className={s.cartaoRotulo}>{numeroSorteio}º sorteado</div>
            <div className={s.parabens}>Parabéns!</div>
            <div className={s.nomeGanhador}>{ganhador.nome}</div>
            {ganhador.detalhe && <div className={s.detalheGanhador}>{ganhador.detalhe}</div>}
            <div className={s.dicaProximo}>Espaço ou clique para o próximo sorteio</div>
            <button type="button" className={s.botaoAusente} onClick={ausente}>
              Não está aqui? Tirar e sortear de novo
            </button>
          </div>
        </div>
      )}

      <canvas ref={tela} className={s.confete} aria-hidden="true" />

      <div className={s.controles}>
        <button type="button" className={s.botaoControle} onClick={telaCheia}>
          Tela cheia (F)
        </button>
        <button type="button" className={s.botaoControle} onClick={() => setPainel((v) => !v)} disabled={fase === "girando" || fase === "revelando"}>
          Ajustes
        </button>
      </div>

      {painel && (
        <aside className={s.painel} aria-label="Ajustes do sorteio">
          <div className={s.painelTopo}>
            <strong>Ajustes do sorteio</strong>
            <button type="button" className={s.fechar} onClick={() => setPainel(false)} aria-label="Fechar ajustes">
              ×
            </button>
          </div>

          <div className={s.grupo}>
            <div className={s.grupoTitulo}>Quem participa</div>
            <div className={s.opcoes}>
              <button
                type="button"
                className={ajustes.fonte === "convidados" ? s.opcaoAtiva : s.opcao}
                onClick={() => mudarAjuste("fonte", "convidados")}
              >
                Todos os convidados ({convidados.length})
              </button>
              <button
                type="button"
                className={ajustes.fonte === "confirmados" ? s.opcaoAtiva : s.opcao}
                onClick={() => mudarAjuste("fonte", "confirmados")}
              >
                Quem confirmou presença ({confirmados.length})
              </button>
            </div>
            <label className={s.check}>
              <input type="checkbox" checked={ajustes.tirarGanhadores} onChange={(e) => mudarAjuste("tirarGanhadores", e.target.checked)} />
              Quem já ganhou sai dos próximos sorteios
            </label>
          </div>

          <div className={s.grupo}>
            <div className={s.grupoTitulo}>Giro</div>
            <div className={s.opcoes}>
              {DURACOES.map((d) => (
                <button key={d.s} type="button" className={ajustes.duracao === d.s ? s.opcaoAtiva : s.opcao} onClick={() => mudarAjuste("duracao", d.s)}>
                  {d.rotulo}
                </button>
              ))}
            </div>
            <label className={s.check}>
              <input type="checkbox" checked={ajustes.som} onChange={(e) => mudarAjuste("som", e.target.checked)} />
              Som (catraca e fanfarra)
            </label>
            <label className={s.check}>
              <input type="checkbox" checked={ajustes.musica} disabled={!ajustes.som} onChange={(e) => mudarAjuste("musica", e.target.checked)} />
              Música de suspense durante o giro
            </label>
          </div>

          <div className={s.grupo}>
            <div className={s.grupoTitulo}>Ganhadores ({ganhadores.length})</div>
            {ganhadores.length === 0 && <p className={s.painelTexto}>Ninguém sorteado ainda.</p>}
            <ol className={s.listaGanhadores}>
              {ganhadores.map((g) => (
                <li key={`${g.id}-${g.em}`}>
                  <span>
                    {g.nome} <small>{hora(g.em)}</small>
                  </span>
                  <button type="button" className={s.linkBotao} onClick={() => devolver(g)} title="Tira da lista de ganhadores e volta a participar">
                    Devolver
                  </button>
                </li>
              ))}
            </ol>
            {(ganhadores.length > 0 || fora.length > 0) && (
              <button type="button" className={s.botaoPerigo} onClick={zerar}>
                Zerar sorteio
              </button>
            )}
          </div>

          <div className={s.grupo}>
            <div className={s.grupoTitulo}>
              Participantes ({participantes.length} de {todos.length})
            </div>
            <p className={s.painelTexto}>Use &quot;Tirar&quot; para quem não está no evento ou não deve concorrer.</p>
            <div className={s.linhaExtra}>
              <input
                className={s.painelInput}
                placeholder="Adicionar nome (quem não está na lista)"
                value={nomeExtra}
                onChange={(e) => setNomeExtra(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && adicionarExtra()}
              />
              <button type="button" className={s.opcao} onClick={adicionarExtra}>
                Adicionar
              </button>
            </div>
            <input className={s.painelInput} placeholder="Buscar nome" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <ul className={s.listaParticipantes}>
              {listaPainel.map((p) => {
                const ganhou = idsGanhadores.has(p.id);
                const estaFora = fora.includes(p.id);
                return (
                  <li key={p.id} className={estaFora ? s.linhaFora : undefined}>
                    <span className={s.nomeLista}>
                      {p.nome}
                      {ganhou && <span className={s.seloGanhou}>ganhou</span>}
                      {estaFora && <span className={s.seloFora}>fora</span>}
                    </span>
                    {p.id.startsWith("extra-") ? (
                      <button type="button" className={s.botaoTirar} onClick={() => removerExtra(p.id)}>
                        Remover
                      </button>
                    ) : (
                      <button type="button" className={estaFora ? s.botaoVoltar : s.botaoTirar} onClick={() => alternarFora(p.id)}>
                        {estaFora ? "Voltar" : "Tirar"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            <button type="button" className={s.opcao} onClick={() => carregar(senha)} disabled={carregando || previa}>
              {carregando ? "Atualizando…" : "Atualizar lista do banco"}
            </button>
            {erro && <p className={s.erro}>{erro}</p>}
          </div>
        </aside>
      )}
    </main>
  );
}

/** Fileira de lâmpadas que correm (devagar parado, rápido girando, piscando juntas no ganhador). */
function Luzes() {
  return (
    <div className={s.luzes} aria-hidden="true">
      {Array.from({ length: 26 }, (_, i) => (
        <span key={i} className={s.luz} style={{ "--i": i } as React.CSSProperties} />
      ))}
    </div>
  );
}
