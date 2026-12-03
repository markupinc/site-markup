import { NextRequest, NextResponse } from "next/server";
import { senhaConfere } from "@/app/convite/servidor";
import { resumoDoCanal, salvarCanal } from "@/lib/disparos/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Canal de envio usado em /convite/envio (o mesmo das campanhas do admin).
 * POST { senha } → { configurado, servidor, token: "••••1234", regras, situacao }
 * POST { senha, servidor, token } → salva o Uazapi (token em branco mantém o atual)
 * POST { senha, regras } → salva as travas da fila
 */
export async function POST(request: NextRequest) {
  const corpo = await request.json().catch(() => null);
  if (!(await senhaConfere(corpo?.senha))) {
    await new Promise((r) => setTimeout(r, 1000));
    return NextResponse.json({ ok: false, erro: "senha_incorreta" }, { status: 401 });
  }
  const erro = await salvarCanal(corpo);
  if (erro) return NextResponse.json({ ok: false, erro }, { status: erro === "falha_ao_salvar" ? 500 : 400 });
  return NextResponse.json(await resumoDoCanal());
}
