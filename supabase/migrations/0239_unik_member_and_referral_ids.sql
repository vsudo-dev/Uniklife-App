-- ============================================================================
--  0239 — every public identifier starts with UNIK
--
--  Two identifiers, one convention.
--
--  1. MEMBER CODE (new). `profiles` had no human-readable identifier at all —
--     only the internal uuid, which nobody reads out on a call, and a
--     self-chosen `handle`, which members can change and which therefore
--     cannot be used to refer to an account. Support, the admin console and
--     anyone asking "which account?" had nothing stable to quote.
--
--     Format: `UNIK-XXXXXX`. RANDOM, NOT SEQUENTIAL, deliberately: a
--     sequential membership number publishes both the total member count and
--     each member's join order on every profile page.
--
--  2. REFERRAL CODE (reformatted). `ensure_referral_code` produced
--     `{HANDLE}-{4 hex}` with a fallback prefix of `UB` — Unikbiz. Neither
--     form carried the brand, and the fallback carried the wrong one.
--
--     Format: `UNIK-{HANDLE}-{4}`, falling back to `UNIK-{6}` when the profile
--     has no usable handle or the preferred code is taken.
--
--  WHY THIS IS SAFE NOW AND WOULD NOT BE LATER
--
--  `referral_codes` holds exactly ONE row on the live database
--  (`UNIKBIZADM-3E3B`, the platform owner's own) and no invite references it.
--  Nobody has shared a referral link, so no printed card, WhatsApp forward or
--  pending attribution breaks. Every additional member makes this migration
--  more expensive; today it costs nothing.
--
--  THE ALPHABET
--
--  Crockford-style: no `I`, `L`, `O`, `U`, or digits `0`/`1`. Both reasons
--  matter for a code read aloud in Telugu-English and typed back in — `0`/`O`
--  and `1`/`I`/`L` are the classic transcription errors, and dropping the
--  vowel `U` means the random part cannot accidentally spell a word.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
--  1. The shared alphabet and generator.
-- ---------------------------------------------------------------------------

create or replace function public.unik_token(n int default 6)
returns text
language plpgsql
volatile
set search_path = ''
as $fn$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTVWXYZ';  -- 30 chars
  out_text text := '';
  i int;
begin
  for i in 1..greatest(n, 1) loop
    out_text := out_text || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return out_text;
end;
$fn$;

comment on function public.unik_token is
  'Random token from a transcription-safe alphabet (no I/L/O/U/0/1). Shared by the member code and the referral-code fallback so both read the same way. See migration 0239.';

-- ---------------------------------------------------------------------------
--  2. Member code.
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists member_code text;

-- Unique only over rows that have one, so a partial backfill never blocks an
-- insert.
create unique index if not exists profiles_member_code_key
  on public.profiles (member_code)
  where member_code is not null;

create or replace function public.ensure_member_code(uid uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  existing text;
  candidate text;
  tries int := 0;
begin
  select member_code into existing from public.profiles where id = uid;
  if existing is not null then return existing; end if;

  -- 30^6 is about 729 million, so a collision is already unlikely; the loop
  -- makes it impossible rather than merely improbable, and widening to 8
  -- characters after 10 attempts means this still terminates if the space
  -- ever does get crowded.
  loop
    tries := tries + 1;
    candidate := 'UNIK-' || public.unik_token(case when tries > 10 then 8 else 6 end);
    begin
      update public.profiles set member_code = candidate where id = uid;
      exit;
    exception when unique_violation then
      if tries > 50 then
        raise exception 'could not allocate a member code for %', uid;
      end if;
    end;
  end loop;

  return candidate;
end;
$fn$;

revoke all on function public.ensure_member_code(uuid) from public;
grant execute on function public.ensure_member_code(uuid) to authenticated;

comment on function public.ensure_member_code is
  'Returns the profile UNIK-XXXXXX member code, allocating one on first call. Idempotent. See migration 0239.';

-- Every new profile gets one immediately, so no caller has to remember to ask.
create or replace function public.trg_profiles_member_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  candidate text;
  tries int := 0;
begin
  if new.member_code is not null then return new; end if;
  loop
    tries := tries + 1;
    candidate := 'UNIK-' || public.unik_token(case when tries > 10 then 8 else 6 end);
    if not exists (select 1 from public.profiles where member_code = candidate) then
      new.member_code := candidate;
      return new;
    end if;
    if tries > 50 then
      -- Never block a signup over a cosmetic identifier; ensure_member_code()
      -- fills it in on the next read.
      return new;
    end if;
  end loop;
end;
$fn$;

drop trigger if exists trg_profiles_member_code on public.profiles;
create trigger trg_profiles_member_code
  before insert on public.profiles
  for each row execute function public.trg_profiles_member_code();

-- Backfill everyone who already exists.
do $bf$
declare
  r record;
  candidate text;
  tries int;
begin
  for r in select id from public.profiles where member_code is null loop
    tries := 0;
    loop
      tries := tries + 1;
      candidate := 'UNIK-' || public.unik_token(case when tries > 10 then 8 else 6 end);
      begin
        update public.profiles set member_code = candidate where id = r.id;
        exit;
      exception when unique_violation then
        if tries > 50 then exit; end if;
      end;
    end loop;
  end loop;
end
$bf$;

-- ---------------------------------------------------------------------------
--  3. Referral code — same prefix, handle kept in the middle.
--
--  The handle stays because a referral code is something a member reads out or
--  puts on a card, and `UNIK-RAVIKUMAR-7F3A` tells the person receiving it who
--  sent them. The member code deliberately does the opposite; they are
--  different identifiers doing different jobs.
-- ---------------------------------------------------------------------------

create or replace function public.ensure_referral_code(uid uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  existing text;
  generated text;
  base text;
  tries int := 0;
begin
  select code into existing from public.referral_codes where user_id = uid;
  if existing is not null then return existing; end if;

  select upper(regexp_replace(coalesce(handle, split_part(name, ' ', 1), ''), '[^a-zA-Z0-9]', '', 'g'))
    into base
    from public.profiles
   where id = uid;

  base := left(coalesce(base, ''), 12);

  loop
    tries := tries + 1;
    if length(base) < 3 or tries > 3 then
      generated := 'UNIK-' || public.unik_token(6);
    else
      generated := 'UNIK-' || base || '-' || public.unik_token(4);
    end if;

    begin
      insert into public.referral_codes (user_id, code) values (uid, generated);
      exit;
    exception when unique_violation then
      -- Either the code is taken (retry with a new suffix) or this user raced
      -- another call and already has one (take theirs).
      select code into existing from public.referral_codes where user_id = uid;
      if existing is not null then return existing; end if;
      if tries > 50 then
        raise exception 'could not allocate a referral code for %', uid;
      end if;
    end;
  end loop;

  return generated;
end;
$fn$;

revoke all on function public.ensure_referral_code(uuid) from public;
grant execute on function public.ensure_referral_code(uuid) to authenticated;

comment on function public.ensure_referral_code is
  'Returns the member UNIK-HANDLE-XXXX referral code, allocating one on first call. Was {HANDLE}-{hex} with a UB fallback before migration 0239.';

-- Reissue any pre-convention code that nobody has actually used. The guard is
-- `referral_invites.code` — the only table that stores a referral code as text
-- (affiliate_conversions attributes by partner_id, not by code). A code with
-- an invite against it is left alone: a live attribution outranks a tidy
-- prefix.
delete from public.referral_codes rc
 where rc.code not like 'UNIK-%'
   and not exists (select 1 from public.referral_invites i where i.code = rc.code);

commit;
