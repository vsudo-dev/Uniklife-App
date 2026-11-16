-- ============================================================================
--  0047_connection_notifications.sql
--  When a connection is requested / accepted / revoked, both parties get
--  in-app notifications (security definer — bypasses RLS so the requester
--  can notify the addressee). Also stream `connections` over Realtime.
-- ============================================================================

-- Prefer existing notice_action values in this migration so we don't depend on
-- ALTER TYPE … ADD VALUE being visible mid-transaction (PG quirk).

create or replace function public.on_connection_changed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requester_name text;
  addressee_name text;
begin
  if tg_op = 'INSERT' then
    select name into requester_name from profiles where id = new.requester_id;
    select name into addressee_name from profiles where id = new.addressee_id;

    if new.state = 'requested' then
      insert into notifications (user_id, type, text, actor_id, actions, entity_type, entity_id)
      values (
        new.addressee_id,
        'connection',
        coalesce(requester_name, 'Someone') || ' wants to connect with you.',
        new.requester_id,
        array['connect']::notice_action[],
        'connection',
        new.id::text
      );
    elsif new.state = 'connected' then
      insert into notifications (user_id, type, text, actor_id, actions, entity_type, entity_id)
      values
        (
          new.addressee_id,
          'connection',
          'You are now connected with ' || coalesce(requester_name, 'a member') || '.',
          new.requester_id,
          array['chat', 'view']::notice_action[],
          'connection',
          new.id::text
        ),
        (
          new.requester_id,
          'connection',
          'You are now connected with ' || coalesce(addressee_name, 'a member') || '.',
          new.addressee_id,
          array['chat', 'view']::notice_action[],
          'connection',
          new.id::text
        );
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    select name into requester_name from profiles where id = new.requester_id;
    select name into addressee_name from profiles where id = new.addressee_id;

    if old.state is distinct from new.state and new.state = 'connected' then
      insert into notifications (user_id, type, text, actor_id, actions, entity_type, entity_id)
      values
        (
          new.requester_id,
          'connection',
          coalesce(addressee_name, 'Someone') || ' accepted your connection request.',
          new.addressee_id,
          array['chat', 'view']::notice_action[],
          'connection',
          new.id::text
        ),
        (
          new.addressee_id,
          'connection',
          'You are now connected with ' || coalesce(requester_name, 'a member') || '.',
          new.requester_id,
          array['chat', 'view']::notice_action[],
          'connection',
          new.id::text
        );
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    select name into requester_name from profiles where id = old.requester_id;
    select name into addressee_name from profiles where id = old.addressee_id;

    if old.state = 'requested' then
      if auth.uid() = old.requester_id then
        -- Requester withdrew
        insert into notifications (user_id, type, text, actor_id, actions, entity_type, entity_id)
        values (
          old.addressee_id,
          'connection',
          coalesce(requester_name, 'Someone') || ' withdrew their connection request.',
          old.requester_id,
          array[]::notice_action[],
          'connection',
          old.id::text
        );
      else
        -- Addressee declined
        insert into notifications (user_id, type, text, actor_id, actions, entity_type, entity_id)
        values (
          old.requester_id,
          'connection',
          coalesce(addressee_name, 'Someone') || ' declined your connection request.',
          old.addressee_id,
          array[]::notice_action[],
          'connection',
          old.id::text
        );
      end if;
    elsif old.state = 'connected' then
      -- Notify the other party only (actor = who removed)
      if auth.uid() = old.requester_id then
        insert into notifications (user_id, type, text, actor_id, actions, entity_type, entity_id)
        values (
          old.addressee_id,
          'connection',
          'You are no longer connected with ' || coalesce(requester_name, 'a member') || '.',
          old.requester_id,
          array[]::notice_action[],
          'connection',
          old.id::text
        );
      elsif auth.uid() = old.addressee_id then
        insert into notifications (user_id, type, text, actor_id, actions, entity_type, entity_id)
        values (
          old.requester_id,
          'connection',
          'You are no longer connected with ' || coalesce(addressee_name, 'a member') || '.',
          old.addressee_id,
          array[]::notice_action[],
          'connection',
          old.id::text
        );
      else
        insert into notifications (user_id, type, text, actor_id, actions, entity_type, entity_id)
        values
          (
            old.requester_id,
            'connection',
            'You are no longer connected with ' || coalesce(addressee_name, 'a member') || '.',
            old.addressee_id,
            array[]::notice_action[],
            'connection',
            old.id::text
          ),
          (
            old.addressee_id,
            'connection',
            'You are no longer connected with ' || coalesce(requester_name, 'a member') || '.',
            old.requester_id,
            array[]::notice_action[],
            'connection',
            old.id::text
          );
      end if;
    end if;
    return old;
  end if;

  return null;
end;
$$;

drop trigger if exists trg_connection_changed on public.connections;
create trigger trg_connection_changed
  after insert or update of state or delete on public.connections
  for each row execute function public.on_connection_changed();

-- Realtime so both clients refresh conn maps + notices promptly
do $$
begin
  alter publication supabase_realtime add table public.connections;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
