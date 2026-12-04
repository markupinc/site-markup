-- Pular da fila de disparo: a pessoa continua na lista como "não enviado", mas o disparo
-- automático passa por cima. Marcado à mão (botão Pular) ou sozinho quando o Uazapi diz que
-- o número não existe / não tem WhatsApp. "Voltar à fila" desmarca.
-- Pode rodar de novo sem quebrar.

alter table public.almoco_convidados add column if not exists pulado boolean not null default false;
alter table public.almoco_convidados add column if not exists pulado_motivo text;
alter table public.disparo_contatos  add column if not exists pulado boolean not null default false;

-- A lista do /convite/envio passa a trazer o "pulado" (muda o formato da resposta: recria)
drop function if exists public.listar_convidados(text, text);
create function public.listar_convidados(
  p_senha text, p_evento text default 'almoco-fim-de-ano-2026'
) returns table (codigo text, nome text, whatsapp text, enviado_em timestamptz, confirmado_em timestamptz,
                 pulado boolean, pulado_motivo text)
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.almoco_senha_ok(p_senha) then
    perform pg_sleep(1);
    raise exception 'senha_incorreta' using errcode = '28000';
  end if;
  return query
    select c.codigo, c.nome, c.whatsapp, c.enviado_em,
           (select min(a.criado_em) from public.almoco_confirmacoes a
             where a.evento = c.evento and c.whatsapp is not null and a.whatsapp = c.whatsapp),
           c.pulado, c.pulado_motivo
      from public.almoco_convidados c
     where c.evento = p_evento
     order by c.ordem, c.criado_em;
end;
$$;
revoke all on function public.listar_convidados(text, text) from public;
grant execute on function public.listar_convidados(text, text) to anon, authenticated;
