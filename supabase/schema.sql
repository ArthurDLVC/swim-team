-- Esquema de Supabase para la sincronización mínima.
-- Ejecútalo entero en: Supabase > SQL Editor.
--
-- Modelo de seguridad: las tablas NO son accesibles directamente (RLS activado y sin
-- políticas). Todo pasa por funciones que exigen el código del club Y el PIN del nadador.
-- Código, PIN y contraseña de administración se guardan solo como hash.
--   · Cada nadador tiene un PIN que reparte el administrador (ver el final del fichero).
--   · La contraseña de administración (10+ caracteres) abre a cualquier nadador del club.
--   · Tras 5 PIN fallidos seguidos el nadador se bloquea 15 minutos (10 fallos para la
--     contraseña de administración).
-- Es seguro volver a ejecutar este fichero entero sobre una base de datos ya creada:
-- conserva los datos y actualiza las funciones.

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

alter table public.clubs add column if not exists admin_hash text;
alter table public.clubs add column if not exists admin_failed int not null default 0;
alter table public.clubs add column if not exists admin_last_failed timestamptz;
alter table public.clubs add column if not exists admin_locked_until timestamptz;

create table if not exists public.member_pins (
  club_id      uuid not null references public.clubs(id) on delete cascade,
  member       text not null,
  pin_hash     text not null,
  failed       int not null default 0,
  last_failed  timestamptz,
  locked_until timestamptz,
  primary key (club_id, member)
);

-- Hilo de comentarios de cada entreno del club: lo ven todos los miembros del club.
-- Solo texto. Los borrados son lógicos (deleted) para que los demás dispositivos se enteren.
create table if not exists public.workout_comments (
  id          bigint generated always as identity primary key,
  club_id     uuid not null references public.clubs(id) on delete cascade,
  workout_id  text not null,
  member      text not null,
  body        text not null,
  deleted     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists workout_comments_sync_idx on public.workout_comments (club_id, updated_at);

alter table public.clubs enable row level security;
alter table public.member_workouts enable row level security;
alter table public.member_pins enable row level security;
alter table public.workout_comments enable row level security;
revoke all on public.clubs, public.member_workouts, public.member_pins, public.workout_comments from anon, authenticated;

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

-- Comprueba el PIN del nadador (o la contraseña de administración) y cuenta los fallos.
-- Devuelve: ok | admin | invalid_pin | no_pin | locked. No lanza excepciones para que el
-- contador de fallos se guarde (una excepción desharía el cambio).
create or replace function public._check_access(p_club uuid, p_member text, p_pin text)
returns text
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  c public.clubs;
  m public.member_pins;
  pin text := coalesce(p_pin, '');
  nf int;
  v_locked boolean := false;
begin
  if pin = '' then return 'invalid_pin'; end if;

  select * into m from public.member_pins where club_id = p_club and member = p_member for update;
  select * into c from public.clubs where id = p_club for update;

  -- 1) PIN del propio nadador
  if m.club_id is not null and (m.locked_until is null or m.locked_until <= now())
     and m.pin_hash = extensions.crypt(pin, m.pin_hash) then
    if m.failed > 0 or m.locked_until is not null then
      update public.member_pins set failed = 0, last_failed = null, locked_until = null
      where club_id = p_club and member = p_member;
    end if;
    return 'ok';
  end if;

  -- 2) contraseña de administración. Tiene 10+ caracteres y los PIN de nadador como mucho 8,
  --    así que un PIN equivocado normal no cuenta contra ella ni puede bloquearla.
  if length(pin) >= 10 and c.admin_hash is not null
     and (c.admin_locked_until is null or c.admin_locked_until <= now()) then
    if c.admin_hash = extensions.crypt(pin, c.admin_hash) then
      if c.admin_failed > 0 or c.admin_locked_until is not null then
        update public.clubs set admin_failed = 0, admin_last_failed = null, admin_locked_until = null
        where id = p_club;
      end if;
      return 'admin';
    end if;
    nf := case when c.admin_last_failed is null or c.admin_last_failed < now() - interval '15 minutes'
               then 1 else c.admin_failed + 1 end;
    update public.clubs
    set admin_failed = nf, admin_last_failed = now(),
        admin_locked_until = case when nf >= 10 then now() + interval '15 minutes' end
    where id = p_club;
  end if;

  -- fallo: se cuenta contra el nadador (si tiene PIN)
  if m.club_id is not null then
    if m.locked_until is not null and m.locked_until > now() then
      v_locked := true;
    else
      nf := case when m.last_failed is null or m.last_failed < now() - interval '15 minutes'
                 then 1 else m.failed + 1 end;
      update public.member_pins
      set failed = nf, last_failed = now(),
          locked_until = case when nf >= 5 then now() + interval '15 minutes' end
      where club_id = p_club and member = p_member;
      v_locked := nf >= 5;
    end if;
  end if;

  return case when v_locked then 'locked'
              when m.club_id is null then 'no_pin'
              else 'invalid_pin' end;
end $$;
revoke all on function public._check_access(uuid, text, text) from public, anon, authenticated;

-- Versiones antiguas (sin PIN): se eliminan para que no sirvan de puerta trasera.
drop function if exists public.pull_member(text, text);
drop function if exists public.push_member(text, text, text, jsonb, boolean, timestamptz);

create or replace function public.login_member(p_code text, p_member text, p_pin text)
returns jsonb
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
  return jsonb_build_object('status', public._check_access(v_club, p_member, p_pin));
end $$;

create or replace function public.pull_member(p_code text, p_member text, p_pin text)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_club uuid := public._club_id(p_code);
  v_status text;
begin
  if v_club is null then
    raise exception 'invalid_club_code' using errcode = '28000';
  end if;
  v_status := public._check_access(v_club, p_member, p_pin);
  if v_status not in ('ok', 'admin') then
    return jsonb_build_object('status', v_status, 'rows', '[]'::jsonb);
  end if;
  return jsonb_build_object('status', v_status, 'rows', coalesce((
    select jsonb_agg(jsonb_build_object(
      'workout_id', m.workout_id, 'data', m.data, 'deleted', m.deleted, 'updated_at', m.updated_at))
    from public.member_workouts m
    where m.club_id = v_club and m.member = p_member), '[]'::jsonb));
end $$;

create or replace function public.push_member(
  p_code text, p_member text, p_pin text, p_workout_id text,
  p_data jsonb, p_deleted boolean, p_updated_at timestamptz
)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_club uuid := public._club_id(p_code);
  v_members jsonb;
  v_status text;
begin
  if v_club is null then
    raise exception 'invalid_club_code' using errcode = '28000';
  end if;

  select members into v_members from public.clubs where id = v_club;
  if not exists (select 1 from jsonb_array_elements(v_members) e where e->>'name' = p_member) then
    raise exception 'invalid_member' using errcode = '22023';
  end if;

  v_status := public._check_access(v_club, p_member, p_pin);
  if v_status not in ('ok', 'admin') then
    return jsonb_build_object('status', v_status);
  end if;

  -- límites para que un acceso indebido no pueda llenar la base de datos gratuita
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
  return jsonb_build_object('status', v_status);
end $$;

revoke all on function public.join_club(text) from public;
revoke all on function public.login_member(text, text, text) from public;
revoke all on function public.pull_member(text, text, text) from public;
revoke all on function public.push_member(text, text, text, text, jsonb, boolean, timestamptz) from public;
grant execute on function public.join_club(text) to anon, authenticated;
grant execute on function public.login_member(text, text, text) to anon, authenticated;
grant execute on function public.pull_member(text, text, text) to anon, authenticated;
grant execute on function public.push_member(text, text, text, text, jsonb, boolean, timestamptz) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Comentarios de los entrenos. Misma seguridad que el resto: código del club + PIN.

drop function if exists public.list_comments(text, text, text, text);
drop function if exists public.comment_counts(text, text, text);

-- Comentarios del club cambiados después de p_since (nulo = los últimos 500 que existen).
-- Incluye los borrados (deleted = true) para que los demás dispositivos los retiren.
create or replace function public.pull_comments(p_code text, p_member text, p_pin text, p_since timestamptz default null)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_club uuid := public._club_id(p_code);
  v_status text;
begin
  if v_club is null then
    raise exception 'invalid_club_code' using errcode = '28000';
  end if;
  v_status := public._check_access(v_club, p_member, p_pin);
  if v_status not in ('ok', 'admin') then
    return jsonb_build_object('status', v_status, 'rows', '[]'::jsonb);
  end if;
  return jsonb_build_object('status', v_status, 'rows', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'workout_id', t.workout_id, 'member', t.member, 'body', t.body,
      'deleted', t.deleted, 'created_at', t.created_at, 'updated_at', t.updated_at)
      order by t.updated_at, t.id)
    from (
      select * from public.workout_comments c
      where c.club_id = v_club
        and ((p_since is null and not c.deleted) or c.updated_at > p_since)
      order by case when p_since is null then c.updated_at end desc,
               case when p_since is not null then c.updated_at end asc,
               c.id
      limit 500) t), '[]'::jsonb));
end $$;

-- Publica un comentario como el nadador p_member.
-- Límites: 400 caracteres, 20 comentarios por entreno y nadador, 10 cada 10 minutos.
create or replace function public.post_comment(p_code text, p_member text, p_pin text, p_workout_id text, p_body text)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_club uuid := public._club_id(p_code);
  v_status text;
  v_body text := btrim(coalesce(p_body, ''));
  v_members jsonb;
  r public.workout_comments;
begin
  if v_club is null then
    raise exception 'invalid_club_code' using errcode = '28000';
  end if;
  select members into v_members from public.clubs where id = v_club;
  if not exists (select 1 from jsonb_array_elements(v_members) e where e->>'name' = p_member) then
    raise exception 'invalid_member' using errcode = '22023';
  end if;
  v_status := public._check_access(v_club, p_member, p_pin);
  if v_status not in ('ok', 'admin') then
    return jsonb_build_object('status', v_status);
  end if;
  if length(coalesce(p_workout_id, '')) = 0 or length(p_workout_id) > 80 then
    raise exception 'invalid_workout_id' using errcode = '22023';
  end if;
  if v_body = '' then
    raise exception 'comment_empty' using errcode = '22023';
  end if;
  if length(v_body) > 400 then
    raise exception 'comment_too_long' using errcode = '22023';
  end if;
  -- se cuentan también los borrados, para que borrar y volver a publicar no esquive el límite
  if (select count(*) from public.workout_comments
      where club_id = v_club and member = p_member and workout_id = p_workout_id) >= 20 then
    raise exception 'workout_comment_limit' using errcode = '22023';
  end if;
  if (select count(*) from public.workout_comments
      where club_id = v_club and member = p_member and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'rate_limited' using errcode = '22023';
  end if;
  insert into public.workout_comments (club_id, workout_id, member, body)
  values (v_club, p_workout_id, p_member, v_body) returning * into r;
  return jsonb_build_object('status', v_status, 'row', jsonb_build_object(
    'id', r.id, 'workout_id', r.workout_id, 'member', r.member, 'body', r.body,
    'deleted', r.deleted, 'created_at', r.created_at, 'updated_at', r.updated_at));
end $$;

-- Borra un comentario: su autor, o el administrador (cualquiera). Borrado lógico.
create or replace function public.delete_comment(p_code text, p_member text, p_pin text, p_id bigint)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_club uuid := public._club_id(p_code);
  v_status text;
  n int;
begin
  if v_club is null then
    raise exception 'invalid_club_code' using errcode = '28000';
  end if;
  v_status := public._check_access(v_club, p_member, p_pin);
  if v_status not in ('ok', 'admin') then
    return jsonb_build_object('status', v_status);
  end if;
  update public.workout_comments
  set deleted = true, body = '', updated_at = now()
  where id = p_id and club_id = v_club and not deleted and (v_status = 'admin' or member = p_member);
  get diagnostics n = row_count;
  return jsonb_build_object('status', v_status, 'deleted', n > 0);
end $$;

revoke all on function public.pull_comments(text, text, text, timestamptz) from public;
revoke all on function public.post_comment(text, text, text, text, text) from public;
revoke all on function public.delete_comment(text, text, text, bigint) from public;
grant execute on function public.pull_comments(text, text, text, timestamptz) to anon, authenticated;
grant execute on function public.post_comment(text, text, text, text, text) to anon, authenticated;
grant execute on function public.delete_comment(text, text, text, bigint) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Funciones de administración: solo para ti, desde el SQL Editor de Supabase.
-- No se pueden llamar desde la app (se les quita el permiso a anon/authenticated).

-- Contraseña de administración del club (abre a cualquier nadador). Mínimo 10 caracteres.
create or replace function public.admin_set_password(p_club text, p_password text)
returns void
language plpgsql
set search_path = public, extensions
as $$
declare n int;
begin
  if length(coalesce(p_password, '')) < 10 then
    raise exception 'La contraseña de administración debe tener al menos 10 caracteres';
  end if;
  update public.clubs
  set admin_hash = extensions.crypt(p_password, extensions.gen_salt('bf', 8)),
      admin_failed = 0, admin_last_failed = null, admin_locked_until = null
  where name = p_club;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Club no encontrado o con nombre repetido: %', p_club; end if;
end $$;

-- PIN de un nadador (4 a 8 caracteres). También lo desbloquea si estaba bloqueado.
create or replace function public.admin_set_pin(p_club text, p_member text, p_pin text)
returns void
language plpgsql
set search_path = public, extensions
as $$
declare v_club uuid;
begin
  if length(coalesce(p_pin, '')) < 4 or length(p_pin) > 8 then
    raise exception 'El PIN debe tener entre 4 y 8 caracteres';
  end if;
  select id into v_club from public.clubs
  where name = p_club and exists (select 1 from jsonb_array_elements(members) e where e->>'name' = p_member);
  if v_club is null then raise exception 'Club o nadador no encontrado: % / %', p_club, p_member; end if;
  insert into public.member_pins (club_id, member, pin_hash)
  values (v_club, p_member, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  on conflict (club_id, member) do update
    set pin_hash = excluded.pin_hash, failed = 0, last_failed = null, locked_until = null;
end $$;

-- Genera un PIN aleatorio de 4 cifras para cada nadador que aún no tiene (o para todos si
-- p_todos = true) y los devuelve en una tabla para que los repartas. Anótalos: no se pueden
-- volver a consultar, solo cambiar.
create or replace function public.admin_generar_pins(p_club text, p_todos boolean default false)
returns table (nadador text, pin text)
language plpgsql
set search_path = public, extensions
as $$
declare
  v_club uuid;
  v_members jsonb;
  e jsonb;
  v_pin text;
begin
  select id, members into v_club, v_members from public.clubs where name = p_club;
  if v_club is null then raise exception 'Club no encontrado: %', p_club; end if;
  for e in select * from jsonb_array_elements(v_members) loop
    if p_todos or not exists (select 1 from public.member_pins where club_id = v_club and member = e->>'name') then
      v_pin := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 10000)::text, 4, '0');
      insert into public.member_pins (club_id, member, pin_hash)
      values (v_club, e->>'name', extensions.crypt(v_pin, extensions.gen_salt('bf', 8)))
      on conflict (club_id, member) do update
        set pin_hash = excluded.pin_hash, failed = 0, last_failed = null, locked_until = null;
      nadador := e->>'name'; pin := v_pin;
      return next;
    end if;
  end loop;
end $$;

revoke all on function public.admin_set_password(text, text) from public, anon, authenticated;
revoke all on function public.admin_set_pin(text, text, text) from public, anon, authenticated;
revoke all on function public.admin_generar_pins(text, boolean) from public, anon, authenticated;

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
--
-- Después de crear el club (o tras actualizar este fichero), configura los accesos:
--
-- 1) Contraseña de administración (te abre a todos los nadadores; larga y solo tuya):
-- select public.admin_set_password('Mi club de natación', 'UNA-CONTRASEÑA-LARGA-TUYA');
--
-- 2) PIN de 4 cifras para cada nadador que no tenga (te devuelve la tabla para repartirlos):
-- select * from public.admin_generar_pins('Mi club de natación');
--    · Para cambiar el de uno:   select public.admin_set_pin('Mi club de natación', 'Ana', '4821');
--    · Para regenerar todos:     select * from public.admin_generar_pins('Mi club de natación', true);
--    · Si añades o renombras un miembro, dale PIN con admin_set_pin / admin_generar_pins.
