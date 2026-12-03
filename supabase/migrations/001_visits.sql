-- Shared PostgreSQL schema for Supabase and the embedded local demo.
create table public.clinic_members (
  user_id uuid not null, clinic_id uuid not null,
  role text not null check(role in ('coordinator','assistant')),
  primary key(user_id, clinic_id)
);
create table public.visits (
 id uuid primary key default gen_random_uuid(), clinic_id uuid not null,
 patient_id uuid not null, alias text not null check(length(alias) between 1 and 80),
 visit_kind text not null, required_role text not null check(required_role in ('dentist','hygienist')),
 duration_min integer not null check(duration_min between 15 and 180),
 preferred_from timestamptz not null, preferred_to timestamptz not null,
 forms_complete boolean not null default false, insurance_verified boolean not null default false,
 contact_confirmed boolean not null default false, version integer not null default 1,
 appointment_id uuid, check(preferred_to > preferred_from)
);
create table public.slots (
 id uuid primary key default gen_random_uuid(), clinic_id uuid not null,
 starts_at timestamptz not null, duration_min integer not null check(duration_min between 15 and 180),
 provider_role text not null check(provider_role in ('dentist','hygienist')),
 chair text not null, booked_visit_id uuid unique references public.visits(id),
 unique(clinic_id, chair, starts_at)
);
alter table public.visits add foreign key(appointment_id) references public.slots(id);
create table public.slot_holds (
 slot_id uuid primary key references public.slots(id),
 visit_id uuid unique not null references public.visits(id), expires_at timestamptz not null
);
create table public.task_drafts (
 visit_id uuid primary key references public.visits(id), version integer not null,
 body jsonb not null, approved boolean not null default false,
 check(jsonb_typeof(body)='array' and jsonb_array_length(body)<=3)
);
create table public.tasks (
 id uuid primary key default gen_random_uuid(), visit_id uuid not null references public.visits(id),
 code text not null check(code in ('forms','insurance','contact')), title text not null,
 unique(visit_id, code)
);
create table public.audit_events (
 id uuid primary key default gen_random_uuid(), visit_id uuid not null references public.visits(id),
 actor_id uuid not null, action text not null, created_at timestamptz not null default now()
);
create table public.request_receipts (
 actor_id uuid not null, request_id uuid not null, command jsonb not null, result jsonb,
 primary key(actor_id,request_id)
);
create function public.is_staff(p_clinic uuid) returns boolean language sql stable
security definer set search_path='' as $$
 select exists(select 1 from public.clinic_members m where m.user_id=auth.uid() and m.clinic_id=p_clinic);
$$;
alter table public.clinic_members enable row level security;
alter table public.visits enable row level security;
alter table public.slots enable row level security;
alter table public.slot_holds enable row level security;
alter table public.task_drafts enable row level security;
alter table public.tasks enable row level security;
alter table public.audit_events enable row level security;
alter table public.request_receipts enable row level security;
create policy member_self on public.clinic_members for select to authenticated using(user_id=auth.uid());
create policy visit_read on public.visits for select to authenticated using(patient_id=auth.uid() or public.is_staff(clinic_id));
create policy slot_staff on public.slots for select to authenticated using(public.is_staff(clinic_id) or exists(select 1 from public.visits v where v.id=booked_visit_id and v.patient_id=auth.uid()));
create policy hold_read on public.slot_holds for select to authenticated using(exists(select 1 from public.visits v where v.id=visit_id));
create policy draft_read on public.task_drafts for select to authenticated using(exists(select 1 from public.visits v where v.id=visit_id and public.is_staff(v.clinic_id)));
create policy task_read on public.tasks for select to authenticated using(exists(select 1 from public.visits v where v.id=visit_id));
create policy audit_read on public.audit_events for select to authenticated using(exists(select 1 from public.visits v where v.id=visit_id));
-- No direct mutation grants. Every transition is authorized and audited in one transaction.
revoke all on public.clinic_members,public.visits,public.slots,public.slot_holds,public.task_drafts,public.tasks,public.audit_events,public.request_receipts from anon,authenticated;
grant select on public.clinic_members,public.visits,public.slots,public.slot_holds,public.task_drafts,public.tasks,public.audit_events to authenticated;

create function public.apply_visit_action(
 p_visit uuid,p_action text,p_version integer,p_slot uuid,p_key uuid,p_draft jsonb default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); v public.visits%rowtype; s public.slots%rowtype;
 receipt public.request_receipts%rowtype; staff boolean; held public.slot_holds%rowtype;
 draft public.task_drafts%rowtype; item jsonb; answer jsonb;
 command jsonb:=jsonb_build_object('visit',p_visit,'action',p_action,'version',p_version,'slot',p_slot,'draft',p_draft);
begin
 if actor is null then raise exception 'sign in required'; end if;
 insert into public.request_receipts(actor_id,request_id,command) values(actor,p_key,command) on conflict do nothing;
 select * into receipt from public.request_receipts where actor_id=actor and request_id=p_key for update;
 if receipt.command <> command then raise exception 'idempotency key reused with different content'; end if;
 if receipt.result is not null then return receipt.result; end if;
 select * into v from public.visits where id=p_visit for update;
 if not found then raise exception 'visit not found'; end if;
 staff:=public.is_staff(v.clinic_id);
 if not staff and v.patient_id<>actor then raise exception 'visit not found'; end if;
 if v.version<>p_version then raise exception 'stale visit; refresh before changing it'; end if;
 if p_action not in ('forms','contact') and not staff then raise exception 'staff permission required'; end if;
 if p_action='forms' then update public.visits set forms_complete=true where id=v.id;
 elsif p_action='contact' then update public.visits set contact_confirmed=true where id=v.id;
 elsif p_action='insurance' then update public.visits set insurance_verified=true where id=v.id;
 elsif p_action='hold' then
   if v.appointment_id is not null then raise exception 'already scheduled'; end if;
   select * into s from public.slots where id=p_slot for update;
   if not found or s.clinic_id<>v.clinic_id or s.provider_role<>v.required_role
      or s.duration_min<v.duration_min or s.starts_at<v.preferred_from or s.starts_at>v.preferred_to then
     raise exception 'slot does not meet visit constraints'; end if;
   if s.booked_visit_id is not null then raise exception 'slot already booked'; end if;
   delete from public.slot_holds where visit_id=v.id and expires_at<=now();
   select * into held from public.slot_holds where slot_id=s.id;
   if found and held.visit_id<>v.id and held.expires_at>now() then raise exception 'slot held by another visit'; end if;
   if exists(select 1 from public.slot_holds where visit_id=v.id and slot_id<>s.id) then raise exception 'release the existing hold first'; end if;
   insert into public.slot_holds(slot_id,visit_id,expires_at) values(s.id,v.id,now()+interval '5 minutes')
   on conflict(slot_id) do update set visit_id=excluded.visit_id,expires_at=excluded.expires_at;
 elsif p_action='release' then delete from public.slot_holds where visit_id=v.id;
 elsif p_action='confirm' then
   if v.appointment_id is not null then raise exception 'already scheduled'; end if;
   if not(v.forms_complete and v.insurance_verified and v.contact_confirmed) then raise exception 'preparation incomplete'; end if;
   select * into held from public.slot_holds where visit_id=v.id;
   if not found or held.expires_at<=now() then raise exception 'active hold required'; end if;
   select * into s from public.slots where id=held.slot_id for update;
   if s.booked_visit_id is not null then raise exception 'slot already booked'; end if;
   update public.slots set booked_visit_id=v.id where id=s.id;
   update public.visits set appointment_id=s.id where id=v.id;
   delete from public.slot_holds where visit_id=v.id;
 elsif p_action='save_draft' then
   if p_draft is null or jsonb_typeof(p_draft)<>'array' or jsonb_array_length(p_draft)>3 then raise exception 'invalid draft'; end if;
   for item in select value from jsonb_array_elements(p_draft) loop
     if item->>'code' not in ('forms','insurance','contact') or item->>'code' is null
       or length(coalesce(item->>'title','')) not between 1 and 160 then raise exception 'invalid task'; end if;
     if (item->>'code'='forms' and v.forms_complete) or (item->>'code'='contact' and v.contact_confirmed)
       or (item->>'code'='insurance' and v.insurance_verified) then raise exception 'task evidence is no longer current'; end if;
   end loop;
   if (select count(*) from jsonb_array_elements(p_draft))<>(select count(distinct value->>'code') from jsonb_array_elements(p_draft)) then raise exception 'duplicate task evidence'; end if;
   insert into public.task_drafts(visit_id,version,body) values(v.id,v.version,p_draft)
   on conflict(visit_id) do update set version=excluded.version,body=excluded.body,approved=false;
 elsif p_action='approve_draft' then
   select * into draft from public.task_drafts where visit_id=v.id for update;
   if not found or draft.version<>v.version or draft.approved then raise exception 'draft missing, stale, or approved'; end if;
   for item in select value from jsonb_array_elements(draft.body) loop
     insert into public.tasks(visit_id,code,title) values(v.id,item->>'code',item->>'title')
     on conflict(visit_id,code) do update set title=excluded.title;
   end loop;
   update public.task_drafts set approved=true where visit_id=v.id;
 else raise exception 'unknown action'; end if;
 if p_action<>'save_draft' then update public.visits set version=version+1 where id=v.id; end if;
 insert into public.audit_events(visit_id,actor_id,action) values(v.id,actor,p_action);
 select jsonb_build_object('visit_id',id,'version',version,'action',p_action) into answer from public.visits where id=v.id;
 update public.request_receipts set result=answer where actor_id=actor and request_id=p_key;
 return answer;
end;$$;
revoke all on function public.is_staff(uuid) from public;
revoke all on function public.apply_visit_action(uuid,text,integer,uuid,uuid,jsonb) from public;
grant execute on function public.is_staff(uuid) to authenticated;
grant execute on function public.apply_visit_action(uuid,text,integer,uuid,uuid,jsonb) to authenticated;
