import { NextRequest, NextResponse } from "next/server";
import { EVENTO } from "@/app/convite/evento";
import { banco, senhaConfere } from "@/app/convite/servidor";
import { enviarComTrava } from "@/lib/disparos/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** O número com e sem o 9 da frente (a confirmação pode ter vindo de um jeito e a lista do outro). */
function comESem9(zap: string): string[] {
  const ddd = zap.slice(0, 2);
  const resto = zap.slice(2);
  if (resto.length === 9 && resto.startsWith("9")) return [zap, ddd + resto.slice(1)];
  if (resto.length === 8) return [zap, `${ddd}9${resto}`];
  return [zap];
}

/**
 * Lembrete de confirmação: segunda mensagem para quem já recebeu o convite e ainda não confirmou.
 * Corpo: { senha, codigo, mensagem, reenviar? }. Passa pelas mesmas travas da fila do convite.
 * 409 ja_confirmou (confirmou nesse meio-tempo) · 409 ja_enviado (lembrete já foi, sem reenviar)
 * 400 convite_nao_enviado (ainda não recebeu o convite).
 * Se o envio falhar, só desfaz a marca: o contato não é pulado (o convite dele já foi).
 */
export async function POST(request: NextRequest) {
  try {
    return await lembrar(request);
  } catch (e) {
    console.error("convite/lembrete:", e);
    const detalhe = e instanceof Error ? e.message.slice(0, 200) : "erro inesperado";
    return NextResponse.json({ ok: false, erro: "erro_interno", detalhe }, { status: 500 });
  }
}

async function lembrar(request: NextRequest) {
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
    .select("codigo, whatsapp, enviado_em, lembrete_em")
    .eq("codigo", codigo)
    .eq("evento", EVENTO.evento_id)
    .maybeSingle();
  if (!atual) return NextResponse.json({ ok: false, erro: "convidado_nao_encontrado" }, { status: 404 });
  if (!atual.enviado_em) return NextResponse.json({ ok: false, erro: "convite_nao_enviado" }, { status: 400 });

  // Mesma regra da lista: confirmou = confirmação ligada a este convite ou com o mesmo WhatsApp (com ou sem o 9)
  const filtro = atual.whatsapp
    ? `codigo.eq.${codigo},whatsapp.in.(${comESem9(atual.whatsapp).join(",")})`
    : `codigo.eq.${codigo}`;
  const buscar = (f: string) =>
    db.from("almoco_confirmacoes").select("criado_em").eq("evento", EVENTO.evento_id).or(f).order("criado_em", { ascending: true }).limit(1);
  let { data: conf, error: erroConf } = await buscar(filtro);
  // Banco ainda sem a coluna codigo (migration 024): confere só pelo número
  if (erroConf && atual.whatsapp) ({ data: conf, error: erroConf } = await buscar(`whatsapp.in.(${comESem9(atual.whatsapp).join(",")})`));
  if (erroConf) return NextResponse.json({ ok: false, erro: "erro_interno", detalhe: "Não consegui conferir a confirmação." }, { status: 500 });
  if (conf?.length) return NextResponse.json({ ok: false, erro: "ja_confirmou", confirmado_em: conf[0].criado_em }, { status: 409 });

  const { status, corpo: resposta } = await enviarComTrava({
    numero: atual.whatsapp,
    texto: mensagem,
    enviadoEm: atual.lembrete_em,
    reenviar,
    async marcar(agora) {
      let q = db.from("almoco_convidados").update({ lembrete_em: agora }).eq("codigo", codigo).eq("evento", EVENTO.evento_id);
      if (!reenviar) q = q.is("lembrete_em", null);
      const { data } = await q.select("codigo");
      return Boolean(data && data.length > 0);
    },
    async desfazer(agora) {
      await db
        .from("almoco_convidados")
        .update({ lembrete_em: atual.lembrete_em })
        .eq("codigo", codigo)
        .eq("evento", EVENTO.evento_id)
        .eq("lembrete_em", agora);
    },
  });
  return NextResponse.json(resposta, { status });
}
