import { NextRequest, NextResponse } from "next/server";
import { adminLogado } from "@/lib/disparos/servidor";
import { dispatchWebhook, leadDeExemplo } from "@/lib/webhooks/dispatch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin → Configurações → Webhooks → Testar. Envia do servidor um lead de exemplo no mesmo
 * formato de um lead real (evento lead.criado, com "teste": true). Corpo: { id }.
 */
export async function POST(request: NextRequest) {
  if (!(await adminLogado())) return NextResponse.json({ ok: false, erro: "nao_autorizado" }, { status: 401 });
  const corpo = await request.json().catch(() => null);
  const id = typeof corpo?.id === "string" ? corpo.id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ ok: false, erro: "pedido_invalido" }, { status: 400 });
  const [r] = await dispatchWebhook("lead.criado", leadDeExemplo(), { webhookId: id, teste: true });
  if (!r) return NextResponse.json({ ok: false, erro: "webhook_nao_encontrado" }, { status: 404 });
  return NextResponse.json({ ok: !r.erro, status: r.status, erro: r.erro });
}
