-- Disparos de WhatsApp pelo Uazapi com travas de segurança (anti-bloqueio).
--
-- disparo_canal: o número que envia (Uazapi) + as regras da fila + o estado da fila.
--   Uma linha só (id = 1). As travas valem para TODOS os envios do número: convite
--   (/convite/envio) e campanhas (/admin/disparos).
-- disparo_reservar(): reserva a vez do próximo envio de forma atômica (trava a linha).
--   Recusa se ainda não deu o intervalo, se está na pausa do lote, fora do horário ou
--   acima do limite do dia. Quando libera, já sorteia o intervalo (ou a pausa) do próximo.
-- disparo_campanhas / disparo_contatos: campanhas futuras com listas próprias.
--
-- Pode rodar de novo sem perder nada (não sobrescreve token, regras nem campanhas).

create table if not exists public.disparo_canal (
  id            int primary key default 1 check (id = 1),
  uazapi_url    text,
  uazapi_token  text,
  -- regras (segundos / minutos / horas no horário de Maceió)
  intervalo_min int not null default 20 check (intervalo_min between 5 and 600),
  intervalo_max int not null default 40 check (intervalo_max between 5 and 600),
  lote          int not null default 10 check (lote between 1 and 200),
  pausa_min     int not null default 20 check (pausa_min between 1 and 240),
  pausa_max     int not null default 30 check (pausa_max between 1 and 240),
  limite_dia    int not null default 100 check (limite_dia between 1 and 2000),
  hora_inicio   int not null default 8  check (hora_inicio between 0 and 23),
  hora_fim      int not null default 20 check (hora_fim between 1 and 24),
  -- estado da fila
  no_lote       int not null default 0,
  em_pausa      boolean not null default false,
  proximo_em    timestamptz,
  ultimo_envio  timestamptz,
  dia           date,
  no_dia        int not null default 0,
  atualizado_em timestamptz not null default now(),
  check (intervalo_min <= intervalo_max),
  check (pausa_min <= pausa_max),
  check (hora_inicio < hora_fim)
);
alter table public.disparo_canal enable row level security;
revoke all on table public.disparo_canal from anon, authenticated;

-- Traz o Uazapi que já estava configurado no convite (se houver)
insert into public.disparo_canal (id, uazapi_url, uazapi_token)
select 1,
       (select valor from public.almoco_config where chave = 'uazapi_url'),
       (select valor from public.almoco_config where chave = 'uazapi_token')
on conflict (id) do nothing;

create or replace function public.disparo_reservar(p_reservar boolean default true)
returns json
language plpgsql security definer set search_path = ''
as $$
declare
  f      public.disparo_canal;
  agora  timestamptz := now();
  hoje   date        := (now() at time zone 'America/Maceio')::date;
  hora   int         := extract(hour from (now() at time zone 'America/Maceio'))::int;
  v_no_dia int;
  prox   timestamptz;
  pausa  boolean := false;
  lote_n int;
  base   json;
begin
  select * into f from public.disparo_canal where id = 1 for update;
  if not found then
    insert into public.disparo_canal (id) values (1) returning * into f;
  end if;

  v_no_dia := case when f.dia is distinct from hoje then 0 else f.no_dia end;
  base := json_build_object(
    'agora', agora, 'no_dia', v_no_dia, 'limite_dia', f.limite_dia,
    'no_lote', f.no_lote, 'lote', f.lote);

  -- 1) horário permitido
  if hora < f.hora_inicio or hora >= f.hora_fim then
    return (base::jsonb || jsonb_build_object('ok', false, 'motivo', 'fora_do_horario',
      'libera_em', ((case when hora < f.hora_inicio then hoje else hoje + 1 end)::timestamp
                   + make_interval(hours => f.hora_inicio)) at time zone 'America/Maceio'))::json;
  end if;

  -- 2) limite do dia
  if v_no_dia >= f.limite_dia then
    return (base::jsonb || jsonb_build_object('ok', false, 'motivo', 'limite_do_dia',
      'libera_em', ((hoje + 1)::timestamp + make_interval(hours => f.hora_inicio)) at time zone 'America/Maceio'))::json;
  end if;

  -- 3) intervalo entre mensagens / pausa do lote
  if f.proximo_em is not null and f.proximo_em > agora then
    return (base::jsonb || jsonb_build_object('ok', false,
      'motivo', case when f.em_pausa then 'pausa' else 'intervalo' end,
      'libera_em', f.proximo_em))::json;
  end if;

  if not p_reservar then
    return (base::jsonb || jsonb_build_object('ok', true, 'motivo', 'livre'))::json;
  end if;

  -- Lote novo se a última mensagem foi há mais tempo que a pausa mínima
  lote_n := case when f.ultimo_envio is null or agora - f.ultimo_envio >= make_interval(mins => f.pausa_min)
                 then 0 else f.no_lote end;
  lote_n := lote_n + 1;

  if lote_n >= f.lote then
    pausa := true;
    prox := agora + make_interval(secs => f.pausa_min * 60 + floor(random() * ((f.pausa_max - f.pausa_min) * 60 + 1)));
    lote_n := 0;
  else
    prox := agora + make_interval(secs => f.intervalo_min + floor(random() * (f.intervalo_max - f.intervalo_min + 1)));
  end if;

  update public.disparo_canal
     set no_lote = lote_n, em_pausa = pausa, proximo_em = prox, ultimo_envio = agora,
         dia = hoje, no_dia = v_no_dia + 1, atualizado_em = agora
   where id = 1;

  return json_build_object('ok', true, 'motivo', 'reservado', 'agora', agora,
    'proximo_em', prox, 'pausa', pausa, 'no_lote', lote_n, 'lote', f.lote,
    'no_dia', v_no_dia + 1, 'limite_dia', f.limite_dia);
end;
$$;
revoke all on function public.disparo_reservar(boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------- campanhas

create table if not exists public.disparo_campanhas (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null check (char_length(nome) between 2 and 120),
  modelos       jsonb not null default '[]'::jsonb check (jsonb_typeof(modelos) = 'array'),
  link          text check (link is null or char_length(link) <= 500),
  arquivada     boolean not null default false,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.disparo_contatos (
  id          uuid primary key default gen_random_uuid(),
  campanha_id uuid not null references public.disparo_campanhas(id) on delete cascade,
  ordem       int not null default 0,
  nome        text not null check (char_length(nome) between 1 and 120),
  whatsapp    text not null check (whatsapp ~ '^[0-9]{10,11}$'), -- DDD + número, sem o 55
  link        text check (link is null or char_length(link) <= 500),
  enviado_em  timestamptz,
  erro        text,
  criado_em   timestamptz not null default now(),
  unique (campanha_id, whatsapp)
);
create index if not exists disparo_contatos_campanha on public.disparo_contatos (campanha_id, ordem);

alter table public.disparo_campanhas enable row level security;
alter table public.disparo_contatos  enable row level security;

drop policy if exists "Admin all disparo_campanhas" on public.disparo_campanhas;
create policy "Admin all disparo_campanhas" on public.disparo_campanhas
  for all using (auth.uid() in (select id from public.admin_profiles));
drop policy if exists "Admin all disparo_contatos" on public.disparo_contatos;
create policy "Admin all disparo_contatos" on public.disparo_contatos
  for all using (auth.uid() in (select id from public.admin_profiles));
