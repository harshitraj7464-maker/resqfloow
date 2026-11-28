-- RESQFLOW security hardening (run once in Supabase SQL Editor AFTER schema.sql + 002_sos_dispatch.sql)
-- Safe to re-run. Fixes found in the v5 audit:
--   1. Users could insert an SOS that is already "ASSIGNED" / pre-assigned to a volunteer.
--   2. Any logged-in user could insert fake audit events / notifications for ANY emergency or person.
--   3. No protection against SOS spam / flooding.

-- 1) A new SOS must start as SOS_CREATED, unassigned, and belong to the caller.
drop policy if exists "emergencies_insert_user" on public.emergencies;
create policy "emergencies_insert_user" on public.emergencies
  for insert with check (
    requester_id = auth.uid()
    and status = 'SOS_CREATED'
    and assigned_volunteer_id is null
    and resolved_at is null
    and cancelled_at is null
  );

-- 2) Audit events / notifications may only be written for emergencies the caller is part of (or by admins).
drop policy if exists "events_insert_auth" on public.emergency_events;
create policy "events_insert_auth" on public.emergency_events
  for insert with check (
    auth.uid() is not null
    and (
      public.is_admin()
      or exists (
        select 1 from public.emergencies e
        where e.id = emergency_id
          and (e.requester_id = auth.uid() or e.assigned_volunteer_id = auth.uid())
      )
    )
  );

drop policy if exists "notifications_insert_auth" on public.notifications;
create policy "notifications_insert_auth" on public.notifications
  for insert with check (
    auth.uid() is not null
    and (
      public.is_admin()
      or recipient_id = auth.uid()::text
      or (
        emergency_id is not null
        and exists (
          select 1 from public.emergencies e
          where e.id = notifications.emergency_id
            and (e.requester_id = auth.uid() or e.assigned_volunteer_id = auth.uid())
        )
      )
    )
  );

-- 3) Anti-spam: max 5 open SOS per user and at least 10 seconds between SOS (admins exempt).
create or replace function public.limit_sos_spam()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_open int;
  v_last timestamptz;
begin
  if public.is_admin() then
    return new;
  end if;

  select count(*), max(created_at) into v_open, v_last
  from public.emergencies
  where requester_id = new.requester_id
    and status not in ('RESOLVED', 'CANCELLED', 'UNABLE_TO_ASSIGN');

  if v_open >= 5 then
    raise exception 'Too many open SOS requests. Cancel or resolve an existing one first.' using errcode = 'P0001';
  end if;
  if v_last is not null and v_last > now() - interval '10 seconds' then
    raise exception 'Please wait a few seconds before sending another SOS.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_limit_sos_spam on public.emergencies;
create trigger trg_limit_sos_spam
  before insert on public.emergencies
  for each row execute function public.limit_sos_spam();

-- Quick self-check: every table must show rowsecurity = true
-- select tablename, rowsecurity from pg_tables where schemaname = 'public';
