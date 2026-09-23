-- ============================================================================
--  0241 — UNIK codes are 8 characters, and only get longer when they must
--
--  0239 minted `UNIK-XXXXXX` (11 characters) for members and
--  `UNIK-{HANDLE}-{4}` (up to 21) for referrals. Both are longer than anything
--  a person wants to read down a phone or type off a card.
--
--  New shape: `UNIK` + 4 characters = **8 total**, no separator.
--
--      UNIK7F3A   UNIK9VSX   UNIKB2KS
--
--  THE LADDER
--
--  Four characters from the 30-symbol alphabet is 810,000 codes. That is
--  plenty now and will not be forever, and collisions bite long before the
--  space is full — by the birthday bound, random 4-character codes start
--  colliding regularly at a few thousand members. So the allocator does not
--  pick a length up front. It tries 4 characters ten times; if every one is
--  taken it moves to 5 (9 total), then 6 (10 total), and so on to 10.
--
--  The effect is that codes stay 8 characters for as long as 8 characters
--  work, each additional digit is bought only when the previous length is
--  genuinely congested, and no member ever has to be renumbered because the
--  platform grew.
--
--  WHAT THIS COSTS, SO IT IS ON THE RECORD
--
--  The referral code loses the handle. `UNIK-RAVIKUMAR-7F3A` told whoever
--  received it who had sent it; `UNIK7F3A` does not. That readability was a
--  deliberate choice in 0239 and it is being traded for length here. The
--  sender is still shown wherever the link is rendered — this only affects a
--  code read aloud with no surrounding context.
--
--  Existing codes are reissued, all references moved together, exactly as
--  0240 did: `referral_codes.code`, `referral_invites.code` and
--  `affiliate_partners.code` are the three places a referral code is stored as
--  text, confirmed by scanning every text column in `public`.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
--  1. One allocator, used by everything.
--
--  0239 and 0240 between them had the widen-on-collision loop written out four
--  times — in `ensure_member_code`, in the insert trigger, in
--  `ensure_referral_code` and in a backfill block. Four copies of a rule is
--  four chances for them to drift. This is the only copy now.
--
--  `p_table` / `p_column` are internal literals, never caller input, and go
--  through `%I` regardless.
-- ---------------------------------------------------------------------------

create or replace function public.unik_alloc(p_table text, p_column text)
returns text
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  len int;
  attempt int;
  candidate text;
  taken boolean;
begin
  for len in 4..10 loop
    for attempt in 1..10 loop
      candidate := 'UNIK' || public.unik_token(len);
      execute format('select exists (select 1 from public.%I where %I = $1)', p_table, p_column)
        into taken
        using candidate;
      if not taken then
        return candidate;
      end if;
    end loop;
  end loop;
  raise exception 'unik_alloc exhausted 4..10 characters for %.%', p_table, p_column;
end;
$fn$;

comment on function public.unik_alloc is
  'Allocates a free UNIK code for a table/column, starting at 8 characters total and widening one character at a time only when the current length keeps colliding. Single source of the format. See migration 0241.';

-- ---------------------------------------------------------------------------
--  2. Member code.
-- ---------------------------------------------------------------------------

create or replace function public.ensure_member_code(uid uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  existing text;
  candidate text;
begin
  select member_code into existing from public.profiles where id = uid;
  if existing is not null then return existing; end if;

  loop
    candidate := public.unik_alloc('profiles', 'member_code');
    begin
      update public.profiles set member_code = candidate where id = uid;
      return candidate;
    exception when unique_violation then
      -- Another session took it between the check and the write. Go again.
      null;
    end;
  end loop;
end;
$fn$;

revoke all on function public.ensure_member_code(uuid) from public;
grant execute on function public.ensure_member_code(uuid) to authenticated;

create or replace function public.trg_profiles_member_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.member_code is null then
    new.member_code := public.unik_alloc('profiles', 'member_code');
  end if;
  return new;
exception when others then
  -- Never block a signup over a cosmetic identifier; ensure_member_code()
  -- fills it in on the next read.
  return new;
end;
$fn$;

-- ---------------------------------------------------------------------------
--  3. Referral code — same allocator, no handle.
-- ---------------------------------------------------------------------------

create or replace function public.ensure_referral_code(uid uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  existing text;
  candidate text;
begin
  select code into existing from public.referral_codes where user_id = uid;
  if existing is not null then return existing; end if;

  loop
    candidate := public.unik_alloc('referral_codes', 'code');
    begin
      insert into public.referral_codes (user_id, code) values (uid, candidate);
      return candidate;
    exception when unique_violation then
      -- Either the code was taken in the gap, or this user raced another call
      -- and already has one. The second case wins.
      select code into existing from public.referral_codes where user_id = uid;
      if existing is not null then return existing; end if;
    end;
  end loop;
end;
$fn$;

revoke all on function public.ensure_referral_code(uuid) from public;
grant execute on function public.ensure_referral_code(uuid) to authenticated;

comment on function public.ensure_referral_code is
  'Returns the member UNIKXXXX referral code, allocating one on first call. Was UNIK-{HANDLE}-{4} before migration 0241, and {HANDLE}-{hex} before 0239.';

-- ---------------------------------------------------------------------------
--  4. Reissue everything already minted in a longer format.
-- ---------------------------------------------------------------------------

do $mig$
declare
  r record;
  fresh text;
begin
  -- Member codes: `UNIK-XXXXXX` -> `UNIKXXXX`.
  for r in select id, member_code from public.profiles where member_code like 'UNIK-%' loop
    fresh := public.unik_alloc('profiles', 'member_code');
    update public.profiles set member_code = fresh where id = r.id;
    raise notice 'member %  ->  %', r.member_code, fresh;
  end loop;

  -- Referral codes, with every text reference that holds one.
  for r in select user_id, code from public.referral_codes where code like 'UNIK-%' loop
    fresh := public.unik_alloc('referral_codes', 'code');
    update public.referral_codes    set code = fresh where user_id = r.user_id;
    update public.referral_invites  set code = fresh where code = r.code;
    update public.affiliate_partners set code = fresh where code = r.code;
    raise notice 'referral %  ->  %', r.code, fresh;
  end loop;
end
$mig$;

commit;
