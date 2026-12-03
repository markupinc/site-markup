import { createAdminClient } from "@/lib/supabase/admin";

interface Webhook {
  id: string;
  nome: string;
  url: string;
}

/**
 * Dispara webhooks ativos para um evento. Não bloqueia o caller —
 * espera as requisições resolverem e atualiza o status no banco,
 * mas erros são silenciados pra não impactar a resposta principal.
 *
 * @param evento  Nome do evento (ex: "lead.criado")
 * @param payload JSON enviado no body
 */
export async function dispatchWebhook(
  evento: string,
  payload: Record<string, unknown>,
  opcoes: { webhookId?: string; teste?: boolean } = {}
): Promise<{ status: number | null; erro: string | null }[]> {
  try {
    const supabase = createAdminClient();
    let consulta = supabase.from("webhooks").select("id, nome, url").eq("evento", evento);
    // Teste (Admin → Configurações → Webhooks → Testar): só o webhook escolhido, mesmo desligado
    consulta = opcoes.webhookId ? consulta.eq("id", opcoes.webhookId) : consulta.eq("ativo", true);
    const { data } = await consulta;

    const webhooks = (data as Webhook[]) || [];
    if (webhooks.length === 0) return [];

    const body = JSON.stringify({
      evento,
      enviado_em: new Date().toISOString(),
      ...(opcoes.teste ? { teste: true } : {}),
      data: payload,
    });

    const resultados = await Promise.allSettled(
      webhooks.map(async (hook) => {
        let status: number | null = null;
        let erro: string | null = null;
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 10_000);
          const res = await fetch(hook.url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "User-Agent": "Markup-Webhook/1.0",
              "X-Markup-Event": evento,
            },
            body,
            signal: controller.signal,
          });
          clearTimeout(timeoutId);
          status = res.status;
          if (!res.ok) {
            erro = `HTTP ${res.status}: ${res.statusText}`;
          }
        } catch (e) {
          erro = e instanceof Error ? e.message : "Erro desconhecido";
        }

        // Atualiza status do webhook (best-effort, ignora erro)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase.from("webhooks") as any)
          .update({
            ultimo_status: status,
            ultimo_disparo_em: new Date().toISOString(),
            ultimo_erro: erro,
          })
          .eq("id", hook.id);
        return { status, erro };
      })
    );
    return resultados.map((r) => (r.status === "fulfilled" ? r.value : { status: null, erro: "falhou" }));
  } catch {
    // ignora — webhook não deve impactar a resposta
    return [];
  }
}

/** Lead de exemplo com os mesmos campos de um lead real (usado no botão Testar). */
export function leadDeExemplo(): Record<string, unknown> {
  const agora = new Date().toISOString();
  return {
    id: "00000000-0000-0000-0000-000000000000",
    nome: "Teste de Webhook",
    email: "teste@markupinc.com.br",
    telefone: "(82) 99999-9999",
    mensagem: "Este é um disparo de teste.",
    empreendimento_id: null,
    origem: "site",
    status: "novo",
    notas: null,
    atendente: null,
    created_at: agora,
    updated_at: agora,
    empreendimentos: { nome: "Horizon", slug: "horizon" },
    empreendimento_nome: "Horizon",
    empreendimento_slug: "horizon",
    pagina_origem: "https://markupincorporacoes.com.br/empreendimentos/horizon",
    landing_page: "https://markupincorporacoes.com.br/empreendimentos/horizon?utm_source=google&utm_medium=cpc&utm_campaign=horizon-pesquisa&gclid=EAIaIQobChMI-exemplo",
    referrer: "https://www.google.com/",
    utm_source: "google",
    utm_medium: "cpc",
    utm_campaign: "horizon-pesquisa",
    utm_content: "anuncio-1",
    utm_term: "apartamento maceio",
    gclid: "EAIaIQobChMI-exemplo",
    gbraid: null,
    wbraid: null,
    fbclid: null,
    respostas_personalizadas: null,
  };
}
