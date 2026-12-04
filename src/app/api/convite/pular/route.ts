import { NextRequest, NextResponse } from "next/server";
import { EVENTO } from "@/app/convite/evento";
import { banco, senhaConfere } from "@/app/convite/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Pular / voltar à fila em /convite/envio. Corpo: { senha, codigo, pulado }.
 * Corpo opcional: motivo (texto). Pulado continua na lista como "não enviado"; o disparo automático passa por cima.
 */
export async function POST(request: NextRequest) {
  const corpo = await request.json().catch(() => null);
  if (!(await senhaConfere(corpo?.senha))) {
    await new Promise((r) => setTimeout(r, 1000));
    return NextResponse.json({ ok: false, erro: "senha_incorreta" }, { status: 401 });
  }
  const codigo = typeof corpo.codigo === "string" ? corpo.codigo.trim().toUpperCase() : "";
  if (!/^[A-Z2-9]{6}$/.test(codigo) || typeof corpo.pulado !== "boolean") {
    return NextResponse.json({ ok: false, erro: "pedido_invalido" }, { status: 400 });
  }
  // motivo: quando a fila pula sozinha por um erro de envio (texto puro, só exibido como texto)
  const motivo = typeof corpo.motivo === "string" ? corpo.motivo.trim().slice(0, 200) : "";
  const { data, error } = await banco()
    .from("almoco_convidados")
    .update({ pulado: corpo.pulado, pulado_motivo: corpo.pulado ? motivo || "Pulado manualmente" : null })
    .eq("codigo", codigo)
    .eq("evento", EVENTO.evento_id)
    .select("codigo");
  if (error) return NextResponse.json({ ok: false, erro: "falha_ao_salvar" }, { status: 500 });
  if (!data?.length) return NextResponse.json({ ok: false, erro: "convidado_nao_encontrado" }, { status: 404 });
  return NextResponse.json({ ok: true, pulado: corpo.pulado });
}
