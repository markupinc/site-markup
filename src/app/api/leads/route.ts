import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchWebhook } from "@/lib/webhooks/dispatch";

const texto = (max: number) => z.string().trim().max(max).optional();

const leadSchema = z.object({
  nome: z.string().trim().min(1, "Nome é obrigatório").max(255),
  telefone: z.string().trim().min(10, "Telefone é obrigatório").max(30, "Telefone inválido"),
  email: z.string().trim().email("E-mail inválido").max(255).optional().or(z.literal("")),
  mensagem: texto(5000),
  empreendimento_id: z.string().uuid("ID inválido").optional(),
  origem: texto(50),
  pagina_origem: texto(2000),
  landing_page: texto(2000),
  referrer: texto(2000),
  utm_source: texto(500),
  utm_medium: texto(500),
  utm_campaign: texto(500),
  utm_content: texto(500),
  utm_term: texto(500),
  gclid: texto(500),
  gbraid: texto(500),
  wbraid: texto(500),
  fbclid: texto(500),
  respostas_personalizadas: z.record(z.string(), z.union([z.string(), z.array(z.string())])).optional(),
  // Armadilha para robôs: campo invisível no formulário. Gente de verdade deixa vazio.
  website: z.string().optional(),
});

// Colunas com tamanho limitado em leads: corta para não perder o lead (o webhook leva o valor inteiro)
const corta = (v: string | undefined, max: number) => (v ? v.slice(0, max) : undefined);

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = leadSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json({ success: false, error: firstIssue.message }, { status: 400 });
    }

    const data = parsed.data;
    if (data.website) return NextResponse.json({ success: true }, { status: 201 }); // robô: finge que deu certo

    const supabase = createAdminClient();

    const insertData: Record<string, unknown> = {
      nome: data.nome,
      telefone: data.telefone.slice(0, 20),
    };
    if (data.email) insertData.email = data.email;
    if (data.mensagem) insertData.mensagem = data.mensagem;
    if (data.empreendimento_id) insertData.empreendimento_id = data.empreendimento_id;
    if (data.origem) insertData.origem = data.origem;
    if (data.pagina_origem) insertData.pagina_origem = data.pagina_origem;
    if (data.referrer) insertData.referrer = data.referrer;
    for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const) {
      if (data[k]) insertData[k] = corta(data[k], 100);
    }

    const { data: created, error } = await supabase
      .from("leads")
      .insert(insertData as any) // eslint-disable-line @typescript-eslint/no-explicit-any
      .select("*, empreendimentos(nome, slug)")
      .single<Record<string, unknown> & { id: string; empreendimentos: { nome: string; slug: string } | null }>();

    if (error || !created) {
      console.error("Lead insert error:", error);
      return NextResponse.json({ success: false, error: "Erro ao salvar lead." }, { status: 500 });
    }

    // IDs de clique e página de entrada (colunas da migration 021). Separado do insert: se a
    // migration ainda não rodou, o lead continua salvo e o webhook leva esses dados mesmo assim.
    const extras: Record<string, string> = {};
    for (const k of ["gclid", "gbraid", "wbraid", "fbclid", "landing_page"] as const) {
      if (data[k]) extras[k] = data[k]!;
    }
    if (Object.keys(extras).length > 0) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase.from("leads") as any).update(extras).eq("id", created.id);
    }

    if (data.respostas_personalizadas && Object.keys(data.respostas_personalizadas).length > 0) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase.from("formulario_respostas") as any).insert({
        lead_id: created.id,
        empreendimento_id: data.empreendimento_id || null,
        respostas: data.respostas_personalizadas,
      });
    }

    // Webhooks (Make etc.) depois de responder: não atrasa o formulário.
    // Mantém os campos de antes (linha do lead) e acrescenta atribuição completa, sem cortes.
    const emp = created.empreendimentos;
    const payload: Record<string, unknown> = {
      ...created,
      empreendimento_nome: emp?.nome ?? null,
      empreendimento_slug: emp?.slug ?? null,
      pagina_origem: data.pagina_origem ?? null,
      landing_page: data.landing_page ?? null,
      referrer: data.referrer ?? null,
      utm_source: data.utm_source ?? null,
      utm_medium: data.utm_medium ?? null,
      utm_campaign: data.utm_campaign ?? null,
      utm_content: data.utm_content ?? null,
      utm_term: data.utm_term ?? null,
      gclid: data.gclid ?? null,
      gbraid: data.gbraid ?? null,
      wbraid: data.wbraid ?? null,
      fbclid: data.fbclid ?? null,
      respostas_personalizadas: data.respostas_personalizadas || null,
    };
    after(() => dispatchWebhook("lead.criado", payload));

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (err) {
    console.error("Lead API error:", err);
    return NextResponse.json({ success: false, error: "Erro interno do servidor." }, { status: 500 });
  }
}
