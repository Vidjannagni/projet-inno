create or replace function public.admin_assign_msr_hierarchy(
  target_msr_id uuid,
  target_manager_id uuid,
  target_territory_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  msr_before jsonb;
  manager_before jsonb;
  affected_profile record;
begin
  if public.current_app_role() <> 'admin' then
    raise exception 'Seul un administrateur peut gérer les affectations.';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = target_msr_id and role = 'msr'
  ) then
    raise exception 'Le profil MSR est introuvable.';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = target_manager_id and role = 'manager'
  ) then
    raise exception 'Le profil manager est introuvable.';
  end if;
  if not exists (
    select 1 from public.territories where id = target_territory_id
  ) then
    raise exception 'Le territoire est introuvable.';
  end if;

  select to_jsonb(profile) into msr_before
  from public.profiles as profile where id = target_msr_id;
  select to_jsonb(profile) into manager_before
  from public.profiles as profile where id = target_manager_id;

  update public.profiles
  set territory_id = target_territory_id
  where id = target_manager_id;
  for affected_profile in
    select id, to_jsonb(profile) as before_data
    from public.profiles as profile
    where manager_id = target_manager_id and id <> target_msr_id
  loop
    update public.profiles set territory_id = target_territory_id
    where id = affected_profile.id;
    insert into public.audit_log(actor_id, entity_type, entity_id, action, changes)
    values (
      (select auth.uid()),
      'profile_assignment',
      affected_profile.id::text,
      'update',
      jsonb_build_object('before', affected_profile.before_data, 'after', (
        select to_jsonb(profile) from public.profiles as profile where id = affected_profile.id
      ))
    );
  end loop;
  update public.profiles
  set manager_id = target_manager_id, territory_id = target_territory_id
  where id = target_msr_id;

  insert into public.audit_log(actor_id, entity_type, entity_id, action, changes)
  values
    (
      (select auth.uid()),
      'profile_assignment',
      target_msr_id::text,
      'update',
      jsonb_build_object('before', msr_before, 'after', (
        select to_jsonb(profile) from public.profiles as profile where id = target_msr_id
      ))
    ),
    (
      (select auth.uid()),
      'manager_territory_assignment',
      target_manager_id::text,
      'update',
      jsonb_build_object('before', manager_before, 'after', (
        select to_jsonb(profile) from public.profiles as profile where id = target_manager_id
      ))
    );
end;
$$;

revoke all on function public.admin_assign_msr_hierarchy(uuid, uuid, uuid)
from public, anon;
grant execute on function public.admin_assign_msr_hierarchy(uuid, uuid, uuid)
to authenticated;
