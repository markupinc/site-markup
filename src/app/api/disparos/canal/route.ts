import { NextRequest, NextResponse } from "next/server";
import { adminLogado, resumoDoCanal, salvarCanal } from "@/lib/disparos/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Canal de envio (Uazapi + travas da fila) para o painel admin (/admin/disparos).
 * POST {} → resumo · POST { servidor, token } → salva Uazapi · POST { regras } → salva travas.
 * Auth: sessão de admin.
 */
export async function POST(request: NextRequest) {
  if (!(await adminLogado())) return NextResponse.json({ ok: false, erro: "nao_autorizado" }, { status: 401 });
  const corpo = (await request.json().catch(() => null)) || {};
  const erro = await salvarCanal(corpo);
  if (erro) return NextResponse.json({ ok: false, erro }, { status: erro === "falha_ao_salvar" ? 500 : 400 });
  return NextResponse.json(await resumoDoCanal());
}
