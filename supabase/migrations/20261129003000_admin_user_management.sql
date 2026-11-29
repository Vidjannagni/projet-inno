create function public.admin_update_profile(
  target_user_id uuid,
  target_full_name text,
  target_role public.app_role,
  target_region text,
  target_manager_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_manager_role public.app_role;
begin
  if public.current_app_role() <> 'admin' then
    raise exception 'Seul un administrateur peut gérer les profils.';
  end if;

  if nullif(trim(target_full_name), '') is null then
    raise exception 'Le nom complet ne peut pas être vide.';
  end if;

  if target_role = 'msr' and target_manager_id is not null then
    select role
    into selected_manager_role
    from public.profiles
    where id = target_manager_id;
    if selected_manager_role is distinct from 'manager' then
      raise exception 'Le responsable sélectionné n’a pas le rôle manager.';
    end if;
  elsif target_manager_id is not null then
    raise exception 'Seuls les MSR peuvent être rattachés à un manager.';
  end if;

  update public.profiles
  set full_name = trim(target_full_name),
      role = target_role,
      region = nullif(trim(target_region), ''),
      manager_id = target_manager_id
  where id = target_user_id;

  if not found then
    raise exception 'Le profil est introuvable.';
  end if;
end;
$$;

revoke all on function public.admin_update_profile(uuid, text, public.app_role, text, uuid)
from public, anon;
grant execute on function public.admin_update_profile(uuid, text, public.app_role, text, uuid)
to authenticated;
