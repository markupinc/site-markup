import { NextRequest, NextResponse } from "next/server";
import { EVENTO } from "@/app/convite/evento";
import { banco, lerConfig, senhaConfere } from "@/app/convite/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Envia o convite de um corretor pelo Uazapi (POST {servidor}/send/text).
 * Corpo: { senha, codigo, mensagem, reenviar? }
 * Marca como enviado ANTES de mandar (dois cliques não mandam duas vezes); sem `reenviar`,
 * quem já foi enviado é recusado. Se o Uazapi falhar, a marca volta ao que era.
 */
export async function POST(request: NextRequest) {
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

  const cfg = await lerConfig(["uazapi_url", "uazapi_token"]);
  if (!cfg.uazapi_url || !cfg.uazapi_token) return NextResponse.json({ ok: false, erro: "uazapi_nao_configurado" }, { status: 400 });

  const db = banco();
  const { data: atual } = await db
    .from("almoco_convidados")
    .select("codigo, whatsapp, enviado_em")
    .eq("codigo", codigo)
    .eq("evento", EVENTO.evento_id)
    .maybeSingle();
  if (!atual) return NextResponse.json({ ok: false, erro: "convidado_nao_encontrado" }, { status: 404 });
  if (!atual.whatsapp) return NextResponse.json({ ok: false, erro: "sem_whatsapp" }, { status: 400 });

  // Marca como enviado já (atômico): sem `reenviar`, só marca quem ainda não foi enviado
  const agora = new Date().toISOString();
  let marca = db.from("almoco_convidados").update({ enviado_em: agora }).eq("codigo", codigo).eq("evento", EVENTO.evento_id);
  if (!reenviar) marca = marca.is("enviado_em", null);
  const { data: marcados } = await marca.select("codigo");
  if (!marcados || marcados.length === 0) {
    return NextResponse.json({ ok: false, erro: "ja_enviado", enviado_em: atual.enviado_em }, { status: 409 });
  }

  const desfazer = () =>
    db.from("almoco_convidados").update({ enviado_em: atual.enviado_em }).eq("codigo", codigo).eq("enviado_em", agora);

  try {
    const resposta = await fetch(`${cfg.uazapi_url}/send/text`, {
      method: "POST",
      headers: { "Content-Type": "application/json", token: cfg.uazapi_token },
      // delay: mostra "digitando…" antes de enviar; linkPreview: cartão do link do convite
      body: JSON.stringify({ number: `55${atual.whatsapp}`, text: mensagem, delay: 1500, linkPreview: true }),
      signal: AbortSignal.timeout(30_000),
    });
    const json = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
      await desfazer();
      const detalhe = String(json?.message_ptbr || json?.message || json?.error || `HTTP ${resposta.status}`).slice(0, 300);
      return NextResponse.json({ ok: false, erro: "uazapi_falhou", status: resposta.status, detalhe }, { status: 502 });
    }
    return NextResponse.json({ ok: true, enviado_em: agora });
  } catch (e) {
    await desfazer();
    const detalhe = e instanceof Error && e.name === "TimeoutError" ? "O Uazapi demorou para responder." : "Não consegui falar com o Uazapi.";
    return NextResponse.json({ ok: false, erro: "uazapi_falhou", detalhe }, { status: 502 });
  }
}
