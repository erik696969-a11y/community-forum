-- ============================================================
-- Súkromné správy medzi susedmi (29. 11. 2026)
--   1) správa „majiteľovi apartmánu“ bez prezradenia, kto tam býva
--      (odosielateľ vidí len svoju kópiu v memoria-nezávislej tabuľke
--      message_outbox; doručené kópie v messages mu RLS neukáže)
--   2) blokovanie odosielateľa (message_blocks)
--   3) nahlásenie správy boardu (RPC report_message → správa pre board)
--   4) denný limit správ proti zneužitiu
-- Aditívna migrácia.
-- ============================================================

-- Normalizácia čísla apartmánu: „6.2.2“, „6-2-2“, „6 2 2“ → „6.2.2“; „14G3“, „14 g 3“ → „14.g.3“; úvodné nuly preč.
create or replace function public.normalize_apartment(p text)
returns text
language sql
immutable
set search_path to ''
as $$
  select nullif(string_agg(case when m[1] ~ '^[0-9]+$' then coalesce(nullif(ltrim(m[1], '0'), ''), '0') else m[1] end, '.' order by ord), '')
  from regexp_matches(lower(coalesce(p, '')), '([0-9]+|[a-z]+)', 'g') with ordinality as t(m, ord);
$$;

-- 1) Kópia pre odosielateľa a označenie doručených kópií
create table if not exists public.message_outbox (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  to_apartment text not null,
  subject text,
  content text not null,
  delivered_count integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.message_outbox enable row level security;
create policy "Sender can view own outbox" on public.message_outbox
  for select using (sender_id = auth.uid() and public.is_approved_user(auth.uid()));
create policy "Sender can delete own outbox" on public.message_outbox
  for delete using (sender_id = auth.uid());

alter table public.messages add column if not exists via_apartment text;
alter table public.messages add column if not exists outbox_id uuid references public.message_outbox(id) on delete set null;

-- Odosielateľ nevidí doručené kópie správy pre apartmán (inak by z recipient_id zistil, kto tam býva).
drop policy if exists "Users can view own sent messages" on public.messages;
create policy "Users can view own sent messages" on public.messages
  for select using (sender_id = auth.uid() and via_apartment is null and public.is_approved_user(auth.uid()));

drop policy if exists "Sender can delete own messages" on public.messages;
create policy "Sender can delete own messages" on public.messages
  for delete using (sender_id = auth.uid() and via_apartment is null and public.is_approved_user(auth.uid()));

-- 2) Blokovanie
create table if not exists public.message_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint message_blocks_not_self check (blocker_id <> blocked_id)
);
alter table public.message_blocks enable row level security;
create policy "Users see own blocks" on public.message_blocks
  for select using (blocker_id = auth.uid());
create policy "Users add own blocks" on public.message_blocks
  for insert with check (blocker_id = auth.uid() and public.is_approved_user(auth.uid()));
create policy "Users remove own blocks" on public.message_blocks
  for delete using (blocker_id = auth.uid());

create or replace function public.is_message_blocked(p_sender uuid, p_recipient uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (select 1 from public.message_blocks b where b.blocker_id = p_recipient and b.blocked_id = p_sender);
$$;
revoke execute on function public.is_message_blocked(uuid, uuid) from public, anon;
grant execute on function public.is_message_blocked(uuid, uuid) to authenticated;

drop policy if exists "Users can send messages" on public.messages;
create policy "Users can send messages" on public.messages
  for insert with check (
    sender_id = auth.uid()
    and public.is_approved_user(auth.uid())
    and (recipient_id is null or public.is_approved_user(recipient_id))
    and (recipient_id is null or not public.is_message_blocked(auth.uid(), recipient_id))
    and via_apartment is null
    and outbox_id is null
  );

-- Mená zablokovaných (pre zoznam v nastaveniach).
create or replace function public.get_my_blocks()
returns table(blocked_id uuid, full_name text, created_at timestamptz)
language sql
stable
security definer
set search_path to ''
as $$
  select b.blocked_id, p.full_name, b.created_at
  from public.message_blocks b join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid()
  order by b.created_at desc;
$$;
revoke execute on function public.get_my_blocks() from public, anon;
grant execute on function public.get_my_blocks() to authenticated;

-- 4) Denný limit (súkromné správy aj správy pre apartmán); board a správy pre board bez limitu.
create or replace function public.messages_daily_limit()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if new.recipient_id is null or new.via_apartment is not null then
    return new;
  end if;
  if public.is_approved_board_member() then
    return new;
  end if;
  if (select count(*) from public.messages m
      where m.sender_id = new.sender_id and m.recipient_id is not null and m.via_apartment is null
        and m.created_at > now() - interval '1 day') >= 30 then
    raise exception 'daily_message_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists messages_daily_limit on public.messages;
create trigger messages_daily_limit before insert on public.messages
  for each row execute function public.messages_daily_limit();

-- 1) Odoslanie správy majiteľovi apartmánu
create or replace function public.send_apartment_message(p_apartment text, p_subject text, p_content text)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_me uuid := auth.uid();
  v_norm text := public.normalize_apartment(p_apartment);
  v_outbox uuid;
  v_count integer;
begin
  if v_me is null or not exists (select 1 from public.profiles where id = v_me and status = 'approved') then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if v_norm is null or coalesce(trim(p_content), '') = '' then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  if length(p_content) > 5000 or length(coalesce(p_subject, '')) > 200 then
    raise exception 'too_long' using errcode = 'P0001';
  end if;
  if not public.is_approved_board_member()
     and (select count(*) from public.message_outbox o where o.sender_id = v_me and o.created_at > now() - interval '1 day') >= 10 then
    raise exception 'daily_apartment_limit' using errcode = 'P0001';
  end if;

  insert into public.message_outbox (sender_id, to_apartment, subject, content)
  values (v_me, trim(p_apartment), nullif(trim(p_subject), ''), trim(p_content))
  returning id into v_outbox;

  insert into public.messages (sender_id, recipient_id, subject, content, via_apartment, outbox_id)
  select v_me, p.id, nullif(trim(p_subject), ''), trim(p_content), trim(p_apartment), v_outbox
  from public.profiles p
  where p.status = 'approved'
    and p.id <> v_me
    and public.normalize_apartment(p.apartment_number) = v_norm
    and not public.is_message_blocked(v_me, p.id);
  get diagnostics v_count = row_count;

  if v_count = 0 then
    delete from public.message_outbox where id = v_outbox;
  else
    update public.message_outbox set delivered_count = v_count where id = v_outbox;
  end if;
  return v_count;
end;
$$;
revoke execute on function public.send_apartment_message(text, text, text) from public, anon;
grant execute on function public.send_apartment_message(text, text, text) to authenticated;

-- 3) Nahlásenie správy boardu: príjemca prepošle správu boardu (súhlasí tým so zdieľaním obsahu).
create or replace function public.report_message(p_message_id uuid, p_reason text, p_block boolean default false)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_me uuid := auth.uid();
  v_msg public.messages%rowtype;
  v_sender text;
begin
  select * into v_msg from public.messages where id = p_message_id;
  if not found or v_msg.recipient_id is distinct from v_me or not public.is_approved_user(v_me) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  select coalesce(full_name, '?') || coalesce(' (' || apartment_number || ')', '') into v_sender from public.profiles where id = v_msg.sender_id;
  insert into public.messages (sender_id, recipient_id, subject, content)
  values (
    v_me, null,
    'Reported message / Mensaje denunciado',
    concat_ws(E'\n',
      'Reason / Motivo: ' || coalesce(nullif(trim(p_reason), ''), '—'),
      'From / De: ' || coalesce(v_sender, '?'),
      'Sent / Enviado: ' || to_char(v_msg.created_at at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI'),
      case when v_msg.via_apartment is not null then 'To apartment / Al apartamento: ' || v_msg.via_apartment end,
      '---',
      'Subject / Asunto: ' || coalesce(v_msg.subject, '—'),
      v_msg.content)
  );
  if p_block and v_msg.sender_id is not null and v_msg.sender_id <> v_me then
    insert into public.message_blocks (blocker_id, blocked_id) values (v_me, v_msg.sender_id) on conflict do nothing;
  end if;
end;
$$;
revoke execute on function public.report_message(uuid, text, boolean) from public, anon;
grant execute on function public.report_message(uuid, text, boolean) to authenticated;
