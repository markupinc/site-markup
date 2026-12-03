// Elementos visuais do convite: marca em texto, símbolo de listras e selo de cera.
// Não há logo oficial em SVG no repositório, então a marca é desenhada em texto.

/** "MARKUP" em Poppins 700 espaçado, com "INCORPORAÇÕES" pequeno e azul embaixo. */
export function Marca({ claro = false, tamanho = 22 }: { claro?: boolean; tamanho?: number }) {
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", lineHeight: 1 }}>
      <span
        style={{
          fontFamily: "var(--font-poppins), sans-serif",
          fontWeight: 700,
          fontSize: tamanho,
          letterSpacing: "0.32em",
          marginRight: "-0.32em", // compensa o espaçamento da última letra para centralizar
          color: claro ? "#FFFFFF" : "#0A0A0A",
        }}
      >
        MARKUP
      </span>
      <span
        style={{
          fontFamily: "var(--font-inter), sans-serif",
          fontWeight: 600,
          fontSize: Math.max(7, Math.round(tamanho * 0.36)),
          letterSpacing: "0.34em",
          marginRight: "-0.34em",
          marginTop: Math.round(tamanho * 0.32),
          color: "#00AEEF",
        }}
      >
        INCORPORAÇÕES
      </span>
    </span>
  );
}

const LISTRAS = [0, 1, 2, 3, 4, 5].map((i) => ({ x1: 5 + i * 6.2, y1: 40, x2: 15 + i * 6.2, y2: 8 }));

/** 6 barras diagonais paralelas: as 4 primeiras azuis, as 2 últimas na cor final. */
export function Listras({ tamanho = 32, corFinal = "#FFFFFF" }: { tamanho?: number; corFinal?: string }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {LISTRAS.map((l, i) => (
        <line key={i} {...l} stroke={i < 4 ? "#00AEEF" : corFinal} strokeWidth={3.4} strokeLinecap="round" />
      ))}
    </svg>
  );
}

// Borda irregular de cera derretida: raio com ondulações fixas (mesmo desenho no servidor e no navegador)
const CERA = (() => {
  const pts: string[] = [];
  const n = 48;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const r = 44 + 2.4 * Math.sin(5 * t) + 1.7 * Math.sin(9 * t + 1) + 1.2 * Math.sin(13 * t + 2) + (i % 11 === 3 ? 2.2 : 0);
    pts.push(`${(r * Math.cos(t)).toFixed(2)},${(r * Math.sin(t)).toFixed(2)}`);
  }
  return `M${pts.join(" L")} Z`;
})();

/** Selo de cera azul com o símbolo de listras em relevo no disco central. */
export function Selo() {
  return (
    <svg viewBox="-50 -50 100 100" width="100%" height="100%" aria-hidden="true" focusable="false" style={{ display: "block", overflow: "visible" }}>
      <defs>
        <radialGradient id="convite-cera" cx="36%" cy="30%" r="78%">
          <stop offset="0%" stopColor="#C9F1FF" />
          <stop offset="32%" stopColor="#3CC6F7" />
          <stop offset="68%" stopColor="#0089BD" />
          <stop offset="100%" stopColor="#00465F" />
        </radialGradient>
        <radialGradient id="convite-disco" cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#5FD3FA" />
          <stop offset="60%" stopColor="#0B9BD0" />
          <stop offset="100%" stopColor="#005F82" />
        </radialGradient>
      </defs>
      <path d={CERA} fill="url(#convite-cera)" />
      <path d={CERA} fill="none" stroke="#00465F" strokeOpacity={0.45} strokeWidth={1.2} />
      <circle r={30} fill="url(#convite-disco)" stroke="#C9F1FF" strokeOpacity={0.55} strokeWidth={1.2} />
      <circle r={27} fill="none" stroke="#003B52" strokeOpacity={0.45} strokeWidth={1.4} />
      {/* listras em relevo: luz deslocada + traço escuro */}
      <g transform="translate(-17 -17) scale(0.708)">
        {LISTRAS.map((l, i) => (
          <line key={`luz${i}`} x1={l.x1 - 1} y1={l.y1 - 1} x2={l.x2 - 1} y2={l.y2 - 1} stroke="#D6F5FF" strokeOpacity={0.7} strokeWidth={3.6} strokeLinecap="round" />
        ))}
        {LISTRAS.map((l, i) => (
          <line key={`sombra${i}`} {...l} stroke={i < 4 ? "#00597A" : "#E8F9FF"} strokeWidth={3.4} strokeLinecap="round" />
        ))}
      </g>
      <ellipse cx={-15} cy={-20} rx={14} ry={7} fill="#FFFFFF" opacity={0.32} transform="rotate(-32 -15 -20)" />
    </svg>
  );
}
