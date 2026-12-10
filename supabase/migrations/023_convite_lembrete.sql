-- Lembrete de confirmação: segunda mensagem para quem recebeu o convite e ainda não confirmou.
-- lembrete_em = quando o lembrete saiu (pelo disparo ou marcado à mão). Não mexe em ninguém da lista.
-- Pode rodar de novo sem quebrar.

alter table public.almoco_convidados add column if not exists lembrete_em timestamptz;

-- A lista do /convite/envio passa a trazer o lembrete_em (muda o formato da resposta: recria)
drop function if exists public.listar_convidados(text, text);
create function public.listar_convidados(
  p_senha text, p_evento text default 'almoco-fim-de-ano-2026'
) returns table (codigo text, nome text, whatsapp text, enviado_em timestamptz, confirmado_em timestamptz,
                 pulado boolean, pulado_motivo text, lembrete_em timestamptz)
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
             where a.evento = c.evento and c.whatsapp is not null
               -- DDD + últimos 8 dígitos: confirma mesmo com ou sem o 9 da frente
               and left(a.whatsapp, 2) || right(a.whatsapp, 8) = left(c.whatsapp, 2) || right(c.whatsapp, 8)),
           c.pulado, c.pulado_motivo, c.lembrete_em
      from public.almoco_convidados c
     where c.evento = p_evento
     order by c.ordem, c.criado_em;
end;
$$;
revoke all on function public.listar_convidados(text, text) from public;
grant execute on function public.listar_convidados(text, text) to anon, authenticated;
