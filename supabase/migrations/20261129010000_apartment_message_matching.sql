-- Správa pre apartmán: tolerantnejšie párovanie čísla a jasná odpoveď pri vlastnom apartmáne.
--  * presná zhoda po normalizácii („6-2-2“ = „6.2.2“), inak zhoda bez oddeľovačov („111“ = „1.1.1“),
--    ale len ak takto zodpovedá jediný apartmán (žiadne hádanie medzi viacerými)
--  * návratová hodnota -1 = zadaný apartmán je len odosielateľov vlastný
create or replace function public.compact_apartment(p text)
returns text
language sql
immutable
set search_path to ''
as $$ select nullif(regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]', '', 'g'), '') $$;

create or replace function public.send_apartment_message(p_apartment text, p_subject text, p_content text)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_me uuid := auth.uid();
  v_norm text := public.normalize_apartment(p_apartment);
  v_compact text := public.compact_apartment(p_apartment);
  v_target text;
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

  -- Ktorý apartmán (v normalizovanom tvare) sa myslí.
  if exists (select 1 from public.profiles p where p.status = 'approved' and public.normalize_apartment(p.apartment_number) = v_norm) then
    v_target := v_norm;
  else
    select min(n) into v_target from (
      select distinct public.normalize_apartment(p.apartment_number) as n
      from public.profiles p
      where p.status = 'approved' and public.compact_apartment(p.apartment_number) = v_compact
    ) x
    having count(*) = 1;
  end if;
  if v_target is null then
    return 0;
  end if;
  if not exists (select 1 from public.profiles p where p.status = 'approved' and p.id <> v_me and public.normalize_apartment(p.apartment_number) = v_target) then
    return -1;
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
    and public.normalize_apartment(p.apartment_number) = v_target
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
