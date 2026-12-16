-- Esquema de Supabase para la sincronización mínima.
-- Ejecútalo entero en: Supabase > SQL Editor.
--
-- Modelo de seguridad: las tablas NO son accesibles directamente (RLS activado y sin
-- políticas). Todo pasa por tres funciones que exigen el código del club. El código se
-- guarda solo como hash. Usa un código largo (12+ caracteres): quien lo tenga puede
-- leer y escribir los datos de cualquier miembro de ese club.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.clubs (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  code_hash  text not null unique,
  members    jsonb not null default '[]'::jsonb,   -- [{"name":"Ana","emoji":"🦈"}, ...]
  created_at timestamptz not null default now()
);

create table if not exists public.member_workouts (
  club_id     uuid not null references public.clubs(id) on delete cascade,
  member      text not null,
  workout_id  text not null,
  data        jsonb,
  deleted     boolean not null default false,
  updated_at  timestamptz not null,
  primary key (club_id, member, workout_id)
);

alter table public.clubs enable row level security;
alter table public.member_workouts enable row level security;
revoke all on public.clubs, public.member_workouts from anon, authenticated;

-- Hash del código: sha256 del texto en minúsculas y sin espacios en los extremos.
create or replace function public._club_id(p_code text)
returns uuid
language sql stable security definer
set search_path = public, extensions
as $$
  select id from public.clubs
  where code_hash = encode(extensions.digest(lower(trim(p_code)), 'sha256'), 'hex');
$$;
revoke all on function public._club_id(text) from public, anon, authenticated;

create or replace function public.join_club(p_code text)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare v public.clubs;
begin
  select * into v from public.clubs
  where code_hash = encode(extensions.digest(lower(trim(p_code)), 'sha256'), 'hex');
  if not found then
    raise exception 'invalid_club_code' using errcode = '28000';
  end if;
  return jsonb_build_object('id', v.id, 'name', v.name, 'members', v.members);
end $$;

create or replace function public.pull_member(p_code text, p_member text)
returns table (workout_id text, data jsonb, deleted boolean, updated_at timestamptz)
language plpgsql security definer
set search_path = public, extensions
as $$
declare v_club uuid := public._club_id(p_code);
begin
  if v_club is null then
    raise exception 'invalid_club_code' using errcode = '28000';
  end if;
  return query
    select m.workout_id, m.data, m.deleted, m.updated_at
    from public.member_workouts m
    where m.club_id = v_club and m.member = p_member;
end $$;

create or replace function public.push_member(
  p_code text, p_member text, p_workout_id text,
  p_data jsonb, p_deleted boolean, p_updated_at timestamptz
)
returns void
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_club uuid := public._club_id(p_code);
  v_members jsonb;
begin
  if v_club is null then
    raise exception 'invalid_club_code' using errcode = '28000';
  end if;

  select members into v_members from public.clubs where id = v_club;
  if not exists (select 1 from jsonb_array_elements(v_members) e where e->>'name' = p_member) then
    raise exception 'invalid_member' using errcode = '22023';
  end if;

  -- límites para que un código filtrado no pueda llenar la base de datos gratuita
  if length(p_workout_id) > 80 then
    raise exception 'invalid_workout_id' using errcode = '22023';
  end if;
  if p_data is not null and pg_column_size(p_data) > 100000 then
    raise exception 'payload_too_large' using errcode = '22023';
  end if;
  if (select count(*) from public.member_workouts where club_id = v_club and member = p_member) >= 500
     and not exists (select 1 from public.member_workouts
                     where club_id = v_club and member = p_member and workout_id = p_workout_id) then
    raise exception 'quota_exceeded' using errcode = '22023';
  end if;

  insert into public.member_workouts as t (club_id, member, workout_id, data, deleted, updated_at)
  values (v_club, p_member, p_workout_id,
          case when p_deleted then null else p_data end,
          p_deleted,
          least(p_updated_at, now() + interval '1 day'))
  on conflict (club_id, member, workout_id) do update
    set data = excluded.data, deleted = excluded.deleted, updated_at = excluded.updated_at
    where t.updated_at < excluded.updated_at;     -- gana el cambio más reciente
end $$;

revoke all on function public.join_club(text) from public;
revoke all on function public.pull_member(text, text) from public;
revoke all on function public.push_member(text, text, text, jsonb, boolean, timestamptz) from public;
grant execute on function public.join_club(text) to anon, authenticated;
grant execute on function public.pull_member(text, text) to anon, authenticated;
grant execute on function public.push_member(text, text, text, jsonb, boolean, timestamptz) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Crear tu club (cambia el nombre, el código y los miembros). Ejecútalo una vez:
--
-- insert into public.clubs (name, code_hash, members) values (
--   'Mi club de natación',
--   encode(extensions.digest(lower(trim('CAMBIA-ESTE-CODIGO-LARGO')), 'sha256'), 'hex'),
--   '[{"name":"Ana","emoji":"🦈"},{"name":"Luis"}]'::jsonb
-- );
--
-- Añadir un miembro más después:
-- update public.clubs set members = members || '[{"name":"Marta","emoji":"🐬"}]'::jsonb
-- where name = 'Mi club de natación';
