// Atribuição do lead (navegador): UTMs + IDs de clique (Google/Meta) + página de entrada.
//
// - UtmCapture (layout raiz) chama capturarAtribuicao() em toda página: se a URL trouxer UTM ou
//   ID de clique, guarda o conjunto (último clique de campanha vence) por 90 dias no localStorage,
//   que é a validade do gclid no Google Ads. Assim a pessoa que entra por um anúncio, navega
//   pelo site ou volta outro dia ainda leva a campanha certa no formulário.
// - Os formulários chamam lerAtribuicao() na hora do envio.

export const CHAVES_CAMPANHA = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "gclid", // Google Ads
  "gbraid", // Google Ads (iOS, app → web)
  "wbraid", // Google Ads (iOS, web → app)
  "fbclid", // Meta
] as const;

export type Atribuicao = Partial<Record<(typeof CHAVES_CAMPANHA)[number] | "landing_page" | "referrer" | "capturado_em", string>>;

const CHAVE = "markup_lead_attribution";
const VALIDADE_MS = 90 * 24 * 60 * 60 * 1000;
const MAX = 500;

function lerGuardada(): Atribuicao {
  try {
    const bruto = localStorage.getItem(CHAVE) || sessionStorage.getItem(CHAVE); // sessionStorage: versão antiga
    if (!bruto) return {};
    const a = JSON.parse(bruto) as Atribuicao & { first_landing?: string; captured_at?: string };
    const quando = Date.parse(a.capturado_em || a.captured_at || "");
    if (quando && Date.now() - quando > VALIDADE_MS) {
      localStorage.removeItem(CHAVE);
      return {};
    }
    if (a.first_landing && !a.landing_page) a.landing_page = a.first_landing;
    return a;
  } catch {
    return {};
  }
}

/** O que a URL atual traz de campanha (vazio se nada). */
function daUrl(): Atribuicao {
  const params = new URLSearchParams(window.location.search);
  const a: Atribuicao = {};
  for (const k of CHAVES_CAMPANHA) {
    const v = params.get(k);
    if (v) a[k] = v.slice(0, MAX);
  }
  return a;
}

const referrerExterno = () => {
  const r = document.referrer || "";
  return r && !r.startsWith(window.location.origin) ? r.slice(0, MAX) : "";
};

/** Chamado em toda página: guarda a campanha quando a URL traz uma. */
export function capturarAtribuicao() {
  try {
    const nova = daUrl();
    const guardada = lerGuardada();
    if (Object.keys(nova).length > 0) {
      // Novo clique de campanha: substitui o conjunto inteiro (não mistura campanhas)
      const a: Atribuicao = { ...nova, landing_page: window.location.href.slice(0, MAX), capturado_em: new Date().toISOString() };
      const ref = referrerExterno();
      if (ref) a.referrer = ref;
      localStorage.setItem(CHAVE, JSON.stringify(a));
      return;
    }
    // Sem campanha na URL: só registra de onde veio (busca orgânica, outro site), sem apagar campanha
    if (!guardada.referrer && !guardada.utm_source && !guardada.gclid) {
      const ref = referrerExterno();
      if (ref) {
        localStorage.setItem(
          CHAVE,
          JSON.stringify({ ...guardada, referrer: ref, landing_page: guardada.landing_page || window.location.href.slice(0, MAX), capturado_em: new Date().toISOString() })
        );
      }
    }
  } catch {
    // armazenamento indisponível (modo privado antigo etc.): os formulários ainda leem a URL
  }
}

/** Atribuição para enviar junto com o formulário. */
export function lerAtribuicao(): Atribuicao {
  if (typeof window === "undefined") return {};
  const nova = daUrl();
  const a: Atribuicao = Object.keys(nova).length > 0 ? { ...nova, landing_page: window.location.href.slice(0, MAX) } : lerGuardada();
  if (!a.referrer) {
    const ref = referrerExterno();
    if (ref) a.referrer = ref;
  }
  delete a.capturado_em;
  return Object.fromEntries(Object.entries(a).filter(([, v]) => typeof v === "string" && v)) as Atribuicao;
}
