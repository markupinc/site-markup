import { NextRequest, NextResponse } from "next/server";
import { EVENTO } from "@/app/convite/evento";
import { banco, senhaConfere } from "@/app/convite/servidor";
import { enviarComTrava } from "@/lib/disparos/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Envia o convite de um corretor pelo Uazapi, respeitando as travas da fila
 * (intervalo, pausa do lote, limite do dia e horário). Corpo: { senha, codigo, mensagem, reenviar? }
 * 429 { erro: "aguarde", motivo, libera_em } quando ainda não é a vez.
 * Marca como enviado ANTES de mandar (dois cliques não mandam duas vezes); sem `reenviar`,
 * quem já foi enviado é recusado. Se o Uazapi falhar, a marca volta ao que era.
 */
export async function POST(request: NextRequest) {
  try {
    return await enviar(request);
  } catch (e) {
    console.error("convite/enviar:", e);
    const detalhe = e instanceof Error ? e.message.slice(0, 200) : "erro inesperado";
    return NextResponse.json({ ok: false, erro: "erro_interno", detalhe }, { status: 500 });
  }
}

async function enviar(request: NextRequest) {
  const corpo = await request.json().catch(() => null);
  if (!(await senhaConfere(corpo?.senha))) {
    await new Promise((r) => setTimeout(r, 1000));
    return NextResponse.json({ ok: false, erro: "senha_incorreta" }, { status: 401 });
  }
  const codigo = typeof corpo.codigo === "string" ? corpo.codigo.trim().toUpperCase() : "";
  const mensagem = typeof corpo.mensagem === "string" ? corpo.mensagem.trim() : "";
  const reenviar = corpo.reenviar === true;
  if (!/^[A-Z2-9]{6}$/.test(codigo) || !mensagem || mensagem.length > 4000) {
    return NextResponse.json({ ok: false, erro: "pedido_invalido" }, { status: 400 });
  }

  const db = banco();
  const { data: atual } = await db
    .from("almoco_convidados")
    .select("codigo, whatsapp, enviado_em")
    .eq("codigo", codigo)
    .eq("evento", EVENTO.evento_id)
    .maybeSingle();
  if (!atual) return NextResponse.json({ ok: false, erro: "convidado_nao_encontrado" }, { status: 404 });

  const { status, corpo: resposta } = await enviarComTrava({
    numero: atual.whatsapp,
    texto: mensagem,
    enviadoEm: atual.enviado_em,
    reenviar,
    async marcar(agora) {
      let q = db.from("almoco_convidados").update({ enviado_em: agora }).eq("codigo", codigo).eq("evento", EVENTO.evento_id);
      if (!reenviar) q = q.is("enviado_em", null);
      const { data } = await q.select("codigo");
      return Boolean(data && data.length > 0);
    },
    async desfazer(agora) {
      await db
        .from("almoco_convidados")
        .update({ enviado_em: atual.enviado_em })
        .eq("codigo", codigo)
        .eq("evento", EVENTO.evento_id)
        .eq("enviado_em", agora);
    },
    async aoNumeroInvalido(detalhe) {
      await db
        .from("almoco_convidados")
        .update({ pulado: true, pulado_motivo: detalhe.slice(0, 200) })
        .eq("codigo", codigo)
        .eq("evento", EVENTO.evento_id);
    },
  });
  return NextResponse.json(resposta, { status });
}
