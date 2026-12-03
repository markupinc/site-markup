// Lê uma lista colada (ou CSV): uma pessoa por linha, com nome, WhatsApp e link opcional,
// separados por vírgula, ponto e vírgula ou tab (do jeito que sai da planilha).

export interface ContatoLido {
  nome: string;
  whatsapp: string; // DDD + número, sem 55
  link: string | null;
}

const TELEFONE = /(?:\+?\s*55[\s.-]*)?\(?\d{2}\)?[\s.-]*9?[\s.-]*\d{4}[\s.-]*\d{4}/;
const LINK = /https?:\/\/[^\s,;"']+/i;

export function lerContatos(texto: string): { validos: ContatoLido[]; ignoradas: string[] } {
  const validos: ContatoLido[] = [];
  const ignoradas: string[] = [];
  const vistos = new Set<string>();

  let primeira = true;
  for (const bruta of texto.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const linha = bruta.trim();
    if (!linha) continue;
    const ehPrimeira = primeira;
    primeira = false;
    const link = linha.match(LINK)?.[0] ?? null;
    const semLink = link ? linha.replace(link, " ") : linha;
    const tel = semLink.match(TELEFONE)?.[0];
    let digitos = tel ? tel.replace(/\D/g, "") : "";
    if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55")) digitos = digitos.slice(2);
    if (digitos.length !== 10 && digitos.length !== 11) {
      // cabeçalho do CSV (1ª linha, sem números: nome;telefone…) não conta como erro
      const cabecalho = ehPrimeira && !/\d/.test(linha) && /nome|name|telefone|whats|celular|fone/i.test(linha);
      if (!cabecalho) ignoradas.push(linha);
      continue;
    }
    const nome = semLink
      .replace(tel!, " ")
      .replace(/["']/g, " ")
      .split(/[;,\t|]/)
      .map((p) => p.replace(/\s+/g, " ").trim())
      .filter(Boolean)[0]
      ?.slice(0, 120);
    if (!nome) {
      ignoradas.push(linha);
      continue;
    }
    if (vistos.has(digitos)) continue;
    vistos.add(digitos);
    validos.push({ nome, whatsapp: digitos, link: link ? link.slice(0, 500) : null });
  }
  return { validos, ignoradas };
}
