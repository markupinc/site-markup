-- Confirmação ligada ao convite, não só ao número.
-- 1) Quem confirma pelo link pessoal (/convite/CODIGO) fica ligado ao convite, mesmo com outro número.
-- 2) /convite/envio pode ligar à mão quem já confirmou com outro número (vincular_confirmacao).
-- Não apaga nem altera nenhuma confirmação existente. Pode rodar de novo sem quebrar.

alter table public.almoco_confirmacoes add column if not exists codigo text;

-- confirmar_presenca ganha p_codigo (opcional). O site antigo, que chama sem ele, continua funcionando.
drop function if exists public.confirmar_presenca(text, text, text, text);
create or replace function public.confirmar_presenca(
  p_nome text, p_whatsapp text, p_imobiliaria text,
  p_evento text default 'almoco-fim-de-ano-2026',
  p_codigo text default null
) returns json
language plpgsql security definer set search_path = ''
as $$
declare
  v_nome text := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
  v_zap  text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_imob text := btrim(regexp_replace(coalesce(p_imobiliaria, ''), '\s+', ' ', 'g'));
  v_codigo text;
  v_novo boolean;
begin
  if coalesce(p_evento, '') !~ '^[a-z0-9-]{3,60}$' then
    raise exception 'evento_invalido' using errcode = '22023';
  end if;
  if char_length(v_zap) in (12, 13) and left(v_zap, 2) = '55' then
    v_zap := substr(v_zap, 3);
  end if;
  if char_length(v_nome) < 3 or position(' ' in v_nome) = 0 or char_length(v_nome) > 80 then
    raise exception 'nome_invalido' using errcode = '22023';
  end if;
  if v_zap !~ '^[0-9]{10,11}$' then
    raise exception 'whatsapp_invalido' using errcode = '22023';
  end if;
  if char_length(v_imob) < 2 or char_length(v_imob) > 80 then
    raise exception 'imobiliaria_invalida' using errcode = '22023';
  end if;

  -- Só guarda o código se ele existe na lista desse evento (código inválido é ignorado, não dá erro)
  select c.codigo into v_codigo from public.almoco_convidados c
   where c.codigo = upper(btrim(coalesce(p_codigo, ''))) and c.evento = p_evento;

  insert into public.almoco_confirmacoes (evento, nome, whatsapp, imobiliaria, codigo)
  values (p_evento, v_nome, v_zap, v_imob, v_codigo)
  on conflict (evento, whatsapp) do update
     set nome = excluded.nome, imobiliaria = excluded.imobiliaria, atualizado_em = now(),
         codigo = coalesce(excluded.codigo, public.almoco_confirmacoes.codigo)
  returning (xmax = 0) into v_novo;

  return json_build_object('ok', true, 'novo', v_novo, 'nome', split_part(v_nome, ' ', 1));
end;
$$;
revoke all on function public.confirmar_presenca(text, text, text, text, text) from public;
grant execute on function public.confirmar_presenca(text, text, text, text, text) to anon, authenticated;

-- Liga à mão uma confirmação (achada pelo número usado nela) a um convidado da lista.
create or replace function public.vincular_confirmacao(
  p_senha text, p_codigo text, p_whatsapp text, p_evento text default 'almoco-fim-de-ano-2026'
) returns json
language plpgsql security definer set search_path = ''
as $$
declare
  v_zap text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_nome text;
  v_em timestamptz;
begin
  if not public.almoco_senha_ok(p_senha) then
    perform pg_sleep(1);
    raise exception 'senha_incorreta' using errcode = '28000';
  end if;
  if char_length(v_zap) in (12, 13) and left(v_zap, 2) = '55' then
    v_zap := substr(v_zap, 3);
  end if;
  if v_zap !~ '^[0-9]{10,11}$' then
    raise exception 'whatsapp_invalido' using errcode = '22023';
  end if;
  if not exists (select 1 from public.almoco_convidados c where c.codigo = p_codigo and c.evento = p_evento) then
    raise exception 'convidado_nao_encontrado' using errcode = '22023';
  end if;

  -- DDD + últimos 8 dígitos: acha a confirmação com ou sem o 9 da frente
  update public.almoco_confirmacoes a
     set codigo = p_codigo
   where a.evento = p_evento
     and left(a.whatsapp, 2) || right(a.whatsapp, 8) = left(v_zap, 2) || right(v_zap, 8)
  returning a.nome, a.criado_em into v_nome, v_em;

  if v_nome is null then
    raise exception 'confirmacao_nao_encontrada' using errcode = '22023';
  end if;
  return json_build_object('ok', true, 'nome', v_nome, 'confirmado_em', v_em);
end;
$$;
revoke all on function public.vincular_confirmacao(text, text, text, text) from public;
grant execute on function public.vincular_confirmacao(text, text, text, text) to anon, authenticated;

-- A lista do /convite/envio: confirmado pelo código do convite OU pelo número (com ou sem o 9)
create or replace function public.listar_convidados(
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
             where a.evento = c.evento
               and (a.codigo = c.codigo
                    or (c.whatsapp is not null
                        and left(a.whatsapp, 2) || right(a.whatsapp, 8) = left(c.whatsapp, 2) || right(c.whatsapp, 8)))),
           c.pulado, c.pulado_motivo, c.lembrete_em
      from public.almoco_convidados c
     where c.evento = p_evento
     order by c.ordem, c.criado_em;
end;
$$;
revoke all on function public.listar_convidados(text, text) from public;
grant execute on function public.listar_convidados(text, text) to anon, authenticated;
