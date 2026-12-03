// Elementos visuais do convite: logo oficial da Markup e selo de cera.
// As imagens em public/convite/ saem de public/assets/logo.png: "claro" é o logo como é
// (para fundo preto), "escuro" troca o branco por preto (para fundo branco) e
// "simbolo-selo" é só o símbolo do M em relevo, para o disco do selo.

/** Logo oficial da Markup (símbolo + MARKUP + INCORPORAÇÕES). */
export function Logo({ claro = false, largura }: { claro?: boolean; largura: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={claro ? "/convite/logo-claro.png" : "/convite/logo-escuro.png"}
      alt="Markup Incorporações"
      width={largura}
      height={Math.round((largura * 365) / 640)}
      style={{ display: "block", width: largura, maxWidth: "100%", height: "auto" }}
    />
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

/** Selo de cera azul com o símbolo do M da Markup em relevo no disco central. */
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
      {/* símbolo do M prensado na cera */}
      <image href="/convite/simbolo-selo.png" x={-21} y={-12.6} width={42} height={25.2} />
      <ellipse cx={-15} cy={-20} rx={14} ry={7} fill="#FFFFFF" opacity={0.32} transform="rotate(-32 -15 -20)" />
    </svg>
  );
}
