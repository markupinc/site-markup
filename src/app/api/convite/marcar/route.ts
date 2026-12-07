import { NextRequest, NextResponse } from "next/server";
import { EVENTO } from "@/app/convite/evento";
import { banco, senhaConfere } from "@/app/convite/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Marcar como enviado à mão (mandou fora do disparo) ou desmarcar. Corpo: { senha, codigo, enviado }.
 * Marcado sai da fila automática; desmarcado volta a ser "não enviado".
 */
export async function POST(request: NextRequest) {
  const corpo = await request.json().catch(() => null);
  if (!(await senhaConfere(corpo?.senha))) {
    await new Promise((r) => setTimeout(r, 1000));
    return NextResponse.json({ ok: false, erro: "senha_incorreta" }, { status: 401 });
  }
  const codigo = typeof corpo.codigo === "string" ? corpo.codigo.trim().toUpperCase() : "";
  if (!/^[A-Z2-9]{6}$/.test(codigo) || typeof corpo.enviado !== "boolean") {
    return NextResponse.json({ ok: false, erro: "pedido_invalido" }, { status: 400 });
  }
  const enviado_em = corpo.enviado ? new Date().toISOString() : null;
  const mudar = corpo.enviado ? { enviado_em, pulado: false, pulado_motivo: null } : { enviado_em };
  const { data, error } = await banco()
    .from("almoco_convidados")
    .update(mudar)
    .eq("codigo", codigo)
    .eq("evento", EVENTO.evento_id)
    .select("codigo");
  if (error) return NextResponse.json({ ok: false, erro: "falha_ao_salvar" }, { status: 500 });
  if (!data?.length) return NextResponse.json({ ok: false, erro: "convidado_nao_encontrado" }, { status: 404 });
  return NextResponse.json({ ok: true, enviado_em });
}
