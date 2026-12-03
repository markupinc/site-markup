# Webhook de leads do site Markup → Make.com

O site markupincorporacoes.com.br envia um webhook a cada formulário preenchido: páginas dos empreendimentos e página de Contato.

## Como conectar

1. No Make, crie um cenário com o módulo **Webhooks → Custom webhook** e copie a URL gerada.
2. Envie a URL para a Markup. Ela é cadastrada no painel do site, em **Configurações → Webhooks**, com o evento "Lead criado".
3. No painel, a Markup clica em **Testar**. O site envia um lead de exemplo com todos os campos, e o Make reconhece a estrutura (use "Redetermine data structure" se precisar).

## Envio

- **Método:** `POST`, com `Content-Type: application/json`.
- **Cabeçalhos:** `User-Agent: Markup-Webhook/1.0` e `X-Markup-Event: lead.criado`.
- **Momento:** logo depois que o lead é salvo, uma vez por envio do formulário.
- **Tempo de resposta:** o site espera até 10 segundos por uma resposta HTTP 2xx e não tenta de novo.
- **Testes:** o disparo do botão "Testar" vem com `"teste": true` no topo. Filtre esse campo no cenário para não criar leads falsos.
- **Duplicidade:** se precisar deduplicar, use `data.id`, que é único para cada lead.

## Campos (`data`)

| Campo | O que é |
|---|---|
| `id` | ID único do lead |
| `created_at` | Data e hora do envio (ISO 8601, UTC) |
| `nome`, `telefone`, `email`, `mensagem` | Dados digitados. O telefone vem como a pessoa digitou. `email` e `mensagem` podem ser `null`. |
| `empreendimento_nome`, `empreendimento_slug` | Empreendimento da página do formulário. Vêm `null` na página de Contato. |
| `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term` | UTMs da campanha, sem cortes |
| `gclid`, `gbraid`, `wbraid` | IDs de clique do Google Ads, para importar conversões offline |
| `fbclid` | ID de clique da Meta |
| `landing_page` | Primeira página que a pessoa abriu ao chegar pelo anúncio, com os parâmetros |
| `pagina_origem` | Página onde o formulário foi enviado |
| `referrer` | Site de onde a pessoa veio (ex.: google.com), quando houver |
| `respostas_personalizadas` | Perguntas extras do formulário do empreendimento, no formato `{ "Pergunta": "Resposta" }`. Respostas de múltipla escolha vêm como lista. Pode ser `null`. |
| `origem` | Sempre `"site"` |

O payload também traz `status`, `empreendimento_id`, `empreendimentos` (objeto com nome e slug), `updated_at`, `notas` e `atendente`. São campos internos do site e podem ser ignorados.

Qualquer campo sem valor vem como `null`.

### Como as UTMs são atribuídas

- **Validade:** quando a pessoa chega por um link com UTM ou gclid, o site guarda esses dados por **90 dias** no navegador dela.
- **Navegação e retorno:** se ela navegar por outras páginas ou voltar outro dia e preencher o formulário, o lead chega com a campanha que a trouxe.
- **Último clique vence:** se ela clicar em outro anúncio depois, vale a campanha do último clique. As campanhas não se misturam.

## Exemplo

```json
{
  "evento": "lead.criado",
  "enviado_em": "2026-12-03T20:34:16.530Z",
  "data": {
    "id": "29f0ab88-1401-4708-8185-c96c84e1bd06",
    "created_at": "2026-12-03T20:34:16.521Z",
    "nome": "Maria Souza",
    "telefone": "(82) 99999-1234",
    "email": "maria@email.com",
    "mensagem": null,
    "empreendimento_nome": "Horizon",
    "empreendimento_slug": "horizon",
    "utm_source": "google",
    "utm_medium": "cpc",
    "utm_campaign": "horizon-pesquisa",
    "utm_content": "anuncio-1",
    "utm_term": "apartamento maceio",
    "gclid": "EAIaIQobChMI...",
    "gbraid": null,
    "wbraid": null,
    "fbclid": null,
    "landing_page": "https://markupincorporacoes.com.br/empreendimentos/horizon?utm_source=google&utm_medium=cpc&utm_campaign=horizon-pesquisa&gclid=EAIaIQobChMI...",
    "pagina_origem": "https://markupincorporacoes.com.br/empreendimentos/horizon",
    "referrer": "https://www.google.com/",
    "respostas_personalizadas": { "Objetivo": "Investir" },
    "origem": "site"
  }
}
```

## Conversão no Google Ads

O site já dispara a conversão "[INSCRIÇÃO SITE]" (conta AW-18387925053) quando o formulário é enviado. Se a agência importar conversões pelo Make usando o `gclid`, combine com a Markup qual das duas vale, para não contar a mesma conversão duas vezes.
