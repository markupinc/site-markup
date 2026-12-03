import { NextRequest, NextResponse } from "next/server";
import { banco, lerConfig, normalizarServidor, senhaConfere, tokenMascarado } from "@/app/convite/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Configuração do Uazapi usado em /convite/envio.
 * POST { senha } → { configurado, servidor, token: "••••1234" }
 * POST { senha, servidor, token } → salva e devolve o mesmo resumo (o token nunca volta inteiro).
 */
export async function POST(request: NextRequest) {
  const corpo = await request.json().catch(() => null);
  if (!(await senhaConfere(corpo?.senha))) {
    await new Promise((r) => setTimeout(r, 1000));
    return NextResponse.json({ ok: false, erro: "senha_incorreta" }, { status: 401 });
  }

  if (corpo.servidor !== undefined || corpo.token !== undefined) {
    const servidor = normalizarServidor(corpo.servidor);
    const token = typeof corpo.token === "string" ? corpo.token.trim() : "";
    if (!servidor) return NextResponse.json({ ok: false, erro: "servidor_invalido" }, { status: 400 });
    const atual = await lerConfig(["uazapi_token"]);
    // Token em branco ao salvar = mantém o que já estava
    const tokenFinal = token || atual.uazapi_token || "";
    if (!tokenFinal || tokenFinal.length < 8) return NextResponse.json({ ok: false, erro: "token_invalido" }, { status: 400 });
    const { error } = await banco()
      .from("almoco_config")
      .upsert(
        [
          { chave: "uazapi_url", valor: servidor },
          { chave: "uazapi_token", valor: tokenFinal },
        ],
        { onConflict: "chave" }
      );
    if (error) return NextResponse.json({ ok: false, erro: "falha_ao_salvar" }, { status: 500 });
  }

  const cfg = await lerConfig(["uazapi_url", "uazapi_token"]);
  return NextResponse.json({
    ok: true,
    configurado: Boolean(cfg.uazapi_url && cfg.uazapi_token),
    servidor: cfg.uazapi_url || "",
    token: tokenMascarado(cfg.uazapi_token || ""),
  });
}
