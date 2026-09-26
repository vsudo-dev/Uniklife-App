-- Phone number for the person you are chatting with — only if they publish it.
--
-- The chat profile panel offers one-tap Call and WhatsApp, which needs the other
-- person's number. Two things stop the client reading it directly:
--
--   · profiles is `select using (true)`, so the column is technically readable by
--     anyone. Building a dial button straight off that would quietly turn every
--     member's number into a one-tap action for strangers.
--   · user_settings — which holds the member's own "Show phone on profile"
--     switch — is owner-only, so the client cannot check the preference it would
--     need to respect.
--
-- So the decision moves server-side. This returns a number only when its owner
-- has switched sharing on AND the caller is actually in a conversation with
-- them. Everyone else gets null, and the panel shows the buttons disabled.

create or replace function public.peer_contact_phone(p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  me      uuid := auth.uid();
  v_share boolean;
  v_phone text;
begin
  if me is null or p_user_id is null then
    return null;
  end if;

  -- Your own number is always yours to see.
  if p_user_id <> me then
    -- Sharing has to be on. Absent row = never opted in (the column defaults
    -- to false), so treat a missing row as "no".
    select coalesce(s.show_phone, false) into v_share
      from public.user_settings s
     where s.user_id = p_user_id;

    if not coalesce(v_share, false) then
      return null;
    end if;

    -- And you have to actually be talking to them: sharing a conversation is
    -- the relationship this panel is rendered from.
    if not exists (
      select 1
        from public.conversation_participants a
        join public.conversation_participants b
          on b.conversation_id = a.conversation_id
       where a.user_id = me
         and b.user_id = p_user_id
    ) then
      return null;
    end if;
  end if;

  select nullif(btrim(coalesce(p.phone, '')), '') into v_phone
    from public.profiles p
   where p.id = p_user_id;

  return v_phone;
end;
$$;

revoke all on function public.peer_contact_phone(uuid) from public, anon;
grant execute on function public.peer_contact_phone(uuid) to authenticated;
