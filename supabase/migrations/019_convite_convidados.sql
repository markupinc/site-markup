-- Convidados da Premiação de fim de ano Markup: um código por corretor.
-- O link de cada um é /convite/CODIGO (sem o nome à mostra). A página /convite/envio
-- (mesma senha da lista) mostra os links, guarda o WhatsApp e marca quem já recebeu.
-- DEPENDE DA 018 (almoco_config, almoco_confirmacoes): rode a 018 antes.
-- Pode rodar mais de uma vez sem quebrar.

create table if not exists public.almoco_convidados (
  codigo        text primary key check (codigo ~ '^[A-Z2-9]{6}$'),
  evento        text not null default 'almoco-fim-de-ano-2026',
  nome          text not null check (char_length(nome) between 2 and 80),
  ordem         integer not null default 0, -- ordem da lista enviada (ranking)
  whatsapp      text check (whatsapp is null or whatsapp ~ '^[0-9]{10,11}$'),
  enviado_em    timestamptz,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.almoco_convidados enable row level security;

-- Lista inicial (sem telefone; o WhatsApp é preenchido em /convite/envio)
insert into public.almoco_convidados (codigo, nome, ordem) values
  ('EWVVBF', 'Max Torres', 1),
  ('TJPR6W', 'Falcão', 2),
  ('NWDVPH', 'Sammy Rocha', 3),
  ('RBCUV7', 'Michell Ribeiro', 4),
  ('J8BATW', 'Edna Prazeres', 5),
  ('6B84J5', 'Diego Moreira dos Reis', 6),
  ('RZTJBW', 'Val Nunes', 7),
  ('ENSXBF', 'Luccas Braga Almeida', 8),
  ('USA4ZR', 'Bruno Menezes', 9),
  ('MTRBTD', 'Wagner', 10),
  ('SDF88G', 'Luciano Almeida', 11),
  ('EYN8WK', 'Waleska Morelatto', 12),
  ('GQC4YV', 'Cláudia Nobre', 13),
  ('NR5FWZ', 'Hermano Pedrosa', 14),
  ('GGE3GD', 'Lauro', 15),
  ('XAYKCH', 'Iza Tavares', 16),
  ('Z6PYJS', 'Richard Gaia Teixeira', 17),
  ('28PGNM', 'Joseano e Pedro', 18),
  ('9899FW', 'Daniel Fireman', 19),
  ('EEKCFJ', 'Marcelo Salles', 20),
  ('4DJKBQ', 'João Oliveira', 21),
  ('6YSZQJ', 'Gustavo Santana', 22),
  ('3NTME6', 'Wal Carvalho', 23),
  ('YQV74P', 'Allison Baracho', 24),
  ('PSTH9Q', 'Adriano Amorim', 25),
  ('KCMWWP', 'Leonardo Setton', 26),
  ('VZ9YC4', 'Bruno Góes', 27),
  ('FMDDKX', 'Raquel Penna', 28),
  ('PVPUTB', 'Sérgio Vasconcelos', 29),
  ('M9QKFQ', 'Willians Godoy', 30),
  ('6Z2F3M', 'Gal Brandão', 31),
  ('E4JXFA', 'Invest In Brazil', 32),
  ('UR69Z5', 'Fernandes - César', 33),
  ('CB3SXR', 'Gustavo Morais', 34),
  ('Q4E8R9', 'Helder Pita', 35),
  ('YP7JNB', 'Paulo/César', 36),
  ('S2KBMD', 'Eduardo Paes', 37),
  ('HQND9Q', 'Vilma Bianchini', 38),
  ('GDVXCK', 'Laura Maurer', 39),
  ('ZYXMXB', 'Roseana', 40),
  ('QQNR2T', 'Rosângela da Silva', 41),
  ('4VNBTP', 'Denis Wanderley', 42),
  ('3JWPCA', 'Paulus Kelson', 43),
  ('2J42KT', 'Fernades', 44),
  ('B4SB74', 'Adriana Costa', 45),
  ('PSCBTV', 'César', 46),
  ('AE84R7', 'Alexandre Wolney', 47),
  ('C3JAR6', 'Martha Rocha', 48),
  ('NWY6Q7', 'Pedro Germano', 49),
  ('Q7PUZ8', 'Yves Murta', 50),
  ('CUQNEH', 'Luciana Albuquerque', 51),
  ('23W48C', 'Tatiana Angeiras', 52),
  ('SU73NR', 'Leonardo Guastaferro', 53),
  ('P2J6N4', 'Miguel Bittencourt', 54),
  ('PFPKRG', 'Lorena Coutinho', 55),
  ('BPPVZK', 'Camyla Brasil', 56),
  ('7XWT93', 'Iracema Silveira', 57),
  ('A9YBHY', 'Caio Sarmento', 58),
  ('WVKP6T', 'Fernanda Sampaio', 59),
  ('W27X7E', 'Jackson Celestino', 60),
  ('CCZQ5R', 'Karin Costa', 61),
  ('96D9E5', 'Gilvânia Vieira', 62),
  ('XX79GK', 'Mário Antero', 63),
  ('RSXUR4', 'Roberta Cavalcante', 64),
  ('NGEG9W', 'Gabriel Piatti', 65),
  ('6Q64WR', 'Tiago Amorim', 66),
  ('9ZGBUZ', 'Maurício Lima', 67),
  ('HQKMKA', 'Gilvania Gaspar', 68),
  ('8372FS', 'Hebel Nutels', 69),
  ('FXCSSB', 'Iracema Dias', 70),
  ('84BZMT', 'Thales Sarmento', 71),
  ('329DQV', 'Matheus Lessa', 72),
  ('BAUAVW', 'Boleado Júnior', 73),
  ('WBQCZ7', 'Paula Negrão', 74),
  ('NZ865R', 'Sofia Christopoulos', 75),
  ('F25QAQ', 'Allan Costa', 76),
  ('FYR3ZB', 'Catarina Cavalcante', 77),
  ('WYH93X', 'Pedro Izidro', 78),
  ('WDBW57', 'Diego Almeida', 79),
  ('Q32WK4', 'Rosângela Ferreira Rocha', 80),
  ('3ZATE4', 'Dyego Cavalcante Pinto', 81),
  ('GH64KB', 'Tiago Moura', 82)
on conflict (codigo) do nothing;

-- Confere a senha da lista (a mesma da 018). Uso interno das funções abaixo.
create or replace function public.almoco_senha_ok(p_senha text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.almoco_config
     where chave = 'senha_lista'
       and valor = encode(extensions.digest(coalesce(p_senha, ''), 'sha256'), 'hex')
  );
$$;

-- Público: devolve só o nome do convidado a partir do código (para montar o convite)
create or replace function public.convidado_por_codigo(
  p_codigo text, p_evento text default 'almoco-fim-de-ano-2026'
) returns text
language sql stable security definer set search_path = ''
as $$
  select c.nome from public.almoco_convidados c
   where c.codigo = upper(btrim(coalesce(p_codigo, ''))) and c.evento = p_evento;
$$;

-- Com senha: lista os convidados, com status de envio e de confirmação (pelo WhatsApp)
create or replace function public.listar_convidados(
  p_senha text, p_evento text default 'almoco-fim-de-ano-2026'
) returns table (codigo text, nome text, whatsapp text, enviado_em timestamptz, confirmado_em timestamptz)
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
             where a.evento = c.evento and c.whatsapp is not null and a.whatsapp = c.whatsapp)
      from public.almoco_convidados c
     where c.evento = p_evento
     order by c.ordem, c.criado_em;
end;
$$;

-- Com senha: cria (p_codigo nulo, gera um código novo) ou atualiza nome e WhatsApp
create or replace function public.salvar_convidado(
  p_senha text, p_codigo text, p_nome text, p_whatsapp text,
  p_evento text default 'almoco-fim-de-ano-2026'
) returns json
language plpgsql security definer set search_path = ''
as $$
declare
  v_nome text := btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g'));
  v_zap  text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_cod  text := upper(btrim(coalesce(p_codigo, '')));
  v_alf  text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_n    int;
begin
  if not public.almoco_senha_ok(p_senha) then
    perform pg_sleep(1);
    raise exception 'senha_incorreta' using errcode = '28000';
  end if;
  if char_length(v_zap) in (12, 13) and left(v_zap, 2) = '55' then
    v_zap := substr(v_zap, 3);
  end if;
  if char_length(v_nome) < 2 or char_length(v_nome) > 80 then
    raise exception 'nome_invalido' using errcode = '22023';
  end if;
  if v_zap <> '' and v_zap !~ '^[0-9]{10,11}$' then
    raise exception 'whatsapp_invalido' using errcode = '22023';
  end if;

  if v_cod = '' then
    loop
      v_cod := '';
      for i in 1..6 loop
        v_cod := v_cod || substr(v_alf, 1 + floor(random() * 31)::int, 1);
      end loop;
      exit when not exists (select 1 from public.almoco_convidados where codigo = v_cod);
    end loop;
    insert into public.almoco_convidados (codigo, evento, nome, whatsapp, ordem)
    values (v_cod, p_evento, v_nome, nullif(v_zap, ''),
            (select coalesce(max(ordem), 0) + 1 from public.almoco_convidados where evento = p_evento));
  else
    update public.almoco_convidados
       set nome = v_nome, whatsapp = nullif(v_zap, ''), atualizado_em = now()
     where codigo = v_cod and evento = p_evento;
    get diagnostics v_n = row_count;
    if v_n = 0 then
      raise exception 'convidado_nao_encontrado' using errcode = '22023';
    end if;
  end if;
  return json_build_object('ok', true, 'codigo', v_cod);
end;
$$;

-- Com senha: marca que o convite foi enviado (botão "Enviar no WhatsApp")
create or replace function public.marcar_convite_enviado(
  p_senha text, p_codigo text, p_evento text default 'almoco-fim-de-ano-2026'
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.almoco_senha_ok(p_senha) then
    perform pg_sleep(1);
    raise exception 'senha_incorreta' using errcode = '28000';
  end if;
  update public.almoco_convidados set enviado_em = now()
   where codigo = upper(btrim(coalesce(p_codigo, ''))) and evento = p_evento;
end;
$$;

-- Com senha: tira alguém da lista
create or replace function public.remover_convidado(
  p_senha text, p_codigo text, p_evento text default 'almoco-fim-de-ano-2026'
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.almoco_senha_ok(p_senha) then
    perform pg_sleep(1);
    raise exception 'senha_incorreta' using errcode = '28000';
  end if;
  delete from public.almoco_convidados
   where codigo = upper(btrim(coalesce(p_codigo, ''))) and evento = p_evento;
end;
$$;

revoke all on table public.almoco_convidados from anon, authenticated;
revoke all on function public.almoco_senha_ok(text) from public, anon, authenticated;
revoke all on function public.convidado_por_codigo(text, text) from public;
revoke all on function public.listar_convidados(text, text) from public;
revoke all on function public.salvar_convidado(text, text, text, text, text) from public;
revoke all on function public.marcar_convite_enviado(text, text, text) from public;
revoke all on function public.remover_convidado(text, text, text) from public;
grant execute on function public.convidado_por_codigo(text, text) to anon, authenticated;
grant execute on function public.listar_convidados(text, text) to anon, authenticated;
grant execute on function public.salvar_convidado(text, text, text, text, text) to anon, authenticated;
grant execute on function public.marcar_convite_enviado(text, text, text) to anon, authenticated;
grant execute on function public.remover_convidado(text, text, text) to anon, authenticated;
