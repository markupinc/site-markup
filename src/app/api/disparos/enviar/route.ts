import { NextRequest, NextResponse } from "next/server";
import { adminLogado, banco, enviarComTrava } from "@/lib/disparos/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Envia a mensagem de um contato de campanha pelo Uazapi, com as travas da fila.
 * Corpo: { contato_id, mensagem, reenviar? }. Auth: sessão de admin.
 * 429 { erro: "aguarde", motivo, libera_em } quando ainda não é a vez.
 */
export async function POST(request: NextRequest) {
  try {
    return await enviar(request);
  } catch (e) {
    console.error("disparos/enviar:", e);
    const detalhe = e instanceof Error ? e.message.slice(0, 200) : "erro inesperado";
    return NextResponse.json({ ok: false, erro: "erro_interno", detalhe }, { status: 500 });
  }
}

async function enviar(request: NextRequest) {
  if (!(await adminLogado())) return NextResponse.json({ ok: false, erro: "nao_autorizado" }, { status: 401 });
  const corpo = await request.json().catch(() => null);
  const id = typeof corpo?.contato_id === "string" ? corpo.contato_id : "";
  const mensagem = typeof corpo?.mensagem === "string" ? corpo.mensagem.trim() : "";
  const reenviar = corpo?.reenviar === true;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !mensagem || mensagem.length > 4000) {
    return NextResponse.json({ ok: false, erro: "pedido_invalido" }, { status: 400 });
  }

  const db = banco();
  const { data: atual } = await db.from("disparo_contatos").select("id, whatsapp, enviado_em").eq("id", id).maybeSingle();
  if (!atual) return NextResponse.json({ ok: false, erro: "contato_nao_encontrado" }, { status: 404 });

  const { status, corpo: resposta } = await enviarComTrava({
    numero: atual.whatsapp,
    texto: mensagem,
    enviadoEm: atual.enviado_em,
    reenviar,
    async marcar(agora) {
      let q = db.from("disparo_contatos").update({ enviado_em: agora, erro: null }).eq("id", id);
      if (!reenviar) q = q.is("enviado_em", null);
      const { data } = await q.select("id");
      return Boolean(data && data.length > 0);
    },
    async desfazer(agora) {
      await db.from("disparo_contatos").update({ enviado_em: atual.enviado_em }).eq("id", id).eq("enviado_em", agora);
    },
    async registrarErro(detalhe) {
      if (detalhe) await db.from("disparo_contatos").update({ erro: detalhe }).eq("id", id);
    },
    async aoNumeroInvalido() {
      await db.from("disparo_contatos").update({ pulado: true }).eq("id", id);
    },
  });
  return NextResponse.json(resposta, { status });
}
