-- Convite do almoço de fim de ano dos corretores (/convite e /convite/lista).
-- Tabela com RLS ligado e sem policies: o site só fala com ela pelas duas funções RPC abaixo.
-- ANTES DE RODAR: troque 'TROQUE-ESTA-SENHA' pela senha da lista (/convite/lista).
-- Pode rodar mais de uma vez sem quebrar.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.almoco_confirmacoes (
  id            uuid primary key default gen_random_uuid(),
  evento        text not null default 'almoco-fim-de-ano-2026',
  nome          text not null check (char_length(nome) between 3 and 80),
  whatsapp      text not null check (whatsapp ~ '^[0-9]{10,11}$'),
  imobiliaria   text not null check (char_length(imobiliaria) between 2 and 80),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (evento, whatsapp)
);
alter table public.almoco_confirmacoes enable row level security;

create table if not exists public.almoco_config (
  chave text primary key,
  valor text not null
);
alter table public.almoco_config enable row level security;

-- senha da lista guardada só como hash. TROCAR antes de rodar.
insert into public.almoco_config (chave, valor)
values ('senha_lista', encode(extensions.digest('TROQUE-ESTA-SENHA', 'sha256'), 'hex'))
on conflict (chave) do update set valor = excluded.valor;

create or replace function public.confirmar_presenca(
  p_nome text, p_whatsapp text, p_imobiliaria text,
  p_evento text default 'almoco-fim-de-ano-2026'
) returns json
language plpgsql security definer set search_path = ''
as $$
declare
  v_nome text := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
  v_zap  text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_imob text := btrim(regexp_replace(coalesce(p_imobiliaria, ''), '\s+', ' ', 'g'));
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

  insert into public.almoco_confirmacoes (evento, nome, whatsapp, imobiliaria)
  values (p_evento, v_nome, v_zap, v_imob)
  on conflict (evento, whatsapp) do update
     set nome = excluded.nome, imobiliaria = excluded.imobiliaria, atualizado_em = now()
  returning (xmax = 0) into v_novo;

  return json_build_object('ok', true, 'novo', v_novo, 'nome', split_part(v_nome, ' ', 1));
end;
$$;

create or replace function public.listar_confirmacoes(
  p_senha text, p_evento text default 'almoco-fim-de-ano-2026'
) returns table (nome text, whatsapp text, imobiliaria text, criado_em timestamptz, atualizado_em timestamptz)
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.almoco_config
     where chave = 'senha_lista'
       and valor = encode(extensions.digest(coalesce(p_senha, ''), 'sha256'), 'hex')
  ) then
    perform pg_sleep(1);
    raise exception 'senha_incorreta' using errcode = '28000';
  end if;
  return query
    select c.nome, c.whatsapp, c.imobiliaria, c.criado_em, c.atualizado_em
      from public.almoco_confirmacoes c
     where c.evento = p_evento
     order by c.criado_em;
end;
$$;

revoke all on table public.almoco_confirmacoes from anon, authenticated;
revoke all on table public.almoco_config       from anon, authenticated;
revoke all on function public.confirmar_presenca(text, text, text, text) from public;
revoke all on function public.listar_confirmacoes(text, text)            from public;
grant execute on function public.confirmar_presenca(text, text, text, text) to anon, authenticated;
grant execute on function public.listar_confirmacoes(text, text)            to anon, authenticated;
