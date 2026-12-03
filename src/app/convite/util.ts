// Funções de apoio do convite e da lista (sem "use client": usadas no servidor e no navegador).

export const supabaseConfigurado = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

/** Nome vindo de ?nome=: até 40 caracteres, primeira letra de cada palavra em maiúscula. */
export function nomeDaUrl(bruto: string | null | undefined): string {
  if (!bruto) return "";
  const limpo = bruto.replace(/\s+/g, " ").trim().slice(0, 40).trim();
  return limpo.toLocaleLowerCase("pt-BR").replace(/(^|\s)(\S)/g, (_, esp, letra) => esp + letra.toLocaleUpperCase("pt-BR"));
}

export const limparTexto = (v: string) => v.replace(/\s+/g, " ").trim();
export const soDigitos = (v: string) => v.replace(/\D/g, "");

/** Tira o 55 do Brasil quando vem junto (12 ou 13 dígitos). */
export function normalizarZap(digitos: string): string {
  return (digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55") ? digitos.slice(2) : digitos;
}

/** (82) 9 9999-9999 para 11 dígitos, (82) 9999-9999 para 10; formata aos poucos enquanto digita. */
export function formatarZap(digitos: string): string {
  const d = digitos.slice(0, 11);
  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  if (d.length <= 6) return `(${ddd}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${ddd}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${ddd}) ${d[2]} ${d.slice(3, 7)}-${d.slice(7)}`;
}

/** Máscara do campo WhatsApp: aceita com ou sem 55 na frente. */
export function mascaraZap(valor: string): string {
  return formatarZap(normalizarZap(soDigitos(valor).slice(0, 13)));
}

export const primeiroNome = (nome: string) => limparTexto(nome).split(" ")[0] || "";
