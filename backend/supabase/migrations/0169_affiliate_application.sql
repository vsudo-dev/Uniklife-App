-- ============================================================================
--  0169 — Joining becomes an application, and membership offers come off
--
--  TWO CHANGES, ONE CAUSE
--
--  The platform is free (0154). Paid membership is withdrawn, so the two
--  membership offers seeded in 0164 promise 20% of a purchase nobody can make.
--  They are deactivated rather than deleted: a partner is already enrolled
--  against an offer id, conversions reference offers, and history that quietly
--  loses its subject is worse than history that says "retired".
--
--  What remains earnable is what staff create with a payment link — courses,
--  events and cohort programmes sold off-platform — which is the model this
--  schema was built for.
--
--  AND JOINING NOW ASKS FOR SOMETHING
--
--  `affiliate_join()` created a partner from nothing but a session. That is the
--  right amount of friction for a free newsletter and the wrong amount for a
--  relationship that ends in a bank transfer: staff were being asked to approve
--  a person they knew nothing about, and the payout details were collected
--  later, separately, by a partner who had already lost interest.
--
--  So the application collects who they are, how they will promote, and where
--  money should be sent — once, at the point of highest intent.
--
--  VALIDATED IN THE DATABASE, NOT ONLY IN THE FORM
--
--  PAN, IFSC and phone are checked here as well as in the two clients. A client
--  check is a courtesy to the person typing; this is the one that decides
--  whether a payout can actually be made. A malformed IFSC discovered at
--  settlement is a failed transfer and a support ticket.
-- ============================================================================

-- ------------------------------------------------------- retire the offers --

update public.affiliate_offers
set active = false,
    eligibility_note = 'Retired: the platform is free, so there is no membership sale to earn on.',
    updated_at = now()
where kind = 'membership';

-- --------------------------------------------------- the application fields --

alter table public.affiliate_partners
  add column if not exists full_name       text,
  add column if not exists phone           text,
  add column if not exists city            text,
  add column if not exists state           text,
  /* How they intend to promote. A list, because most people have more than one
     and the honest answer to "which single channel" is usually wrong. */
  add column if not exists promo_channels  text[] not null default '{}',
  add column if not exists audience_note   text,
  /* When they accepted the programme terms. A timestamp rather than a boolean,
     because "did they agree" and "which version did they agree to, and when" are
     different questions and only the second one survives a dispute. */
  add column if not exists agreed_terms_at timestamptz;

comment on column public.affiliate_partners.promo_channels is
  'Where this partner says they will promote — whatsapp, instagram, youtube, community, offline, website, other.';
comment on column public.affiliate_partners.agreed_terms_at is
  'When the programme terms were accepted. Null means the application predates the terms gate.';

-- ------------------------------------------------------------- validation --

create or replace function public.affiliate_valid_pan(p text)
returns boolean language sql immutable as $$
  select p is not null and upper(btrim(p)) ~ '^[A-Z]{5}[0-9]{4}[A-Z]$';
$$;

create or replace function public.affiliate_valid_ifsc(p text)
returns boolean language sql immutable as $$
  select p is not null and upper(btrim(p)) ~ '^[A-Z]{4}0[A-Z0-9]{6}$';
$$;

create or replace function public.affiliate_valid_upi(p text)
returns boolean language sql immutable as $$
  select p is not null and btrim(p) ~ '^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.]{1,}$';
$$;

create or replace function public.affiliate_valid_phone(p text)
returns boolean language sql immutable as $$
  select p is not null and regexp_replace(p, '[^0-9]', '', 'g') ~ '^[6-9][0-9]{9}$';
$$;

-- ------------------------------------------------------------------ apply --

create or replace function public.affiliate_apply(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid      uuid := auth.uid();
  v_existing public.affiliate_partners;
  v_partner  public.affiliate_partners;
  v_code     text;
  v_handle   text;
  v_method   text := lower(coalesce(p ->> 'payoutMethod', 'upi'));
  v_name     text := btrim(coalesce(p ->> 'fullName', ''));
  v_phone    text := btrim(coalesce(p ->> 'phone', ''));
  v_city     text := btrim(coalesce(p ->> 'city', ''));
  v_pan      text := upper(btrim(coalesce(p ->> 'pan', '')));
  v_gstin    text := upper(btrim(coalesce(p ->> 'gstin', '')));
  v_upi      text := btrim(coalesce(p ->> 'payoutUpi', ''));
  v_acc      text := btrim(coalesce(p ->> 'bankAcc', ''));
  v_ifsc     text := upper(btrim(coalesce(p ->> 'bankIfsc', '')));
  v_chan     text[];
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in to apply');
  end if;

  select * into v_existing from public.affiliate_partners where user_id = v_uid;
  if v_existing.id is not null and v_existing.status in ('active', 'suspended') then
    /* An approved partner edits their details through the portal, not by
       re-applying — re-applying would have to decide what happens to their
       approval, and silently keeping it is how a suspended account walks back in. */
    return jsonb_build_object('ok', false, 'error', 'You are already in the programme', 'status', v_existing.status);
  end if;

  if v_name = '' then return jsonb_build_object('ok', false, 'error', 'Enter your full name'); end if;
  if not public.affiliate_valid_phone(v_phone) then
    return jsonb_build_object('ok', false, 'error', 'Enter a valid 10-digit mobile number');
  end if;
  if v_city = '' then return jsonb_build_object('ok', false, 'error', 'Enter your city'); end if;

  /* PAN is not optional, and the reason is money rather than bureaucracy:
     without one, s.194H is deducted at 20% instead of 2%, and the partner
     discovers that at their first payout. */
  if not public.affiliate_valid_pan(v_pan) then
    return jsonb_build_object('ok', false, 'error', 'Enter a valid PAN (like ABCDE1234F)');
  end if;
  if v_gstin <> '' and length(v_gstin) <> 15 then
    return jsonb_build_object('ok', false, 'error', 'A GSTIN is 15 characters, or leave it blank');
  end if;

  if v_method not in ('upi', 'bank') then v_method := 'upi'; end if;
  if v_method = 'upi' then
    if not public.affiliate_valid_upi(v_upi) then
      return jsonb_build_object('ok', false, 'error', 'Enter a valid UPI ID (like name@bank)');
    end if;
  else
    if length(regexp_replace(v_acc, '[^0-9]', '', 'g')) < 6 then
      return jsonb_build_object('ok', false, 'error', 'Enter your bank account number');
    end if;
    if not public.affiliate_valid_ifsc(v_ifsc) then
      return jsonb_build_object('ok', false, 'error', 'Enter a valid IFSC (like HDFC0001234)');
    end if;
  end if;

  if (p ->> 'agreedTerms') is distinct from 'true' then
    return jsonb_build_object('ok', false, 'error', 'Accept the programme terms to continue');
  end if;

  select coalesce(array_agg(value), '{}')
    into v_chan
  from jsonb_array_elements_text(coalesce(p -> 'promoChannels', '[]'::jsonb)) as value
  where value in ('whatsapp', 'instagram', 'youtube', 'facebook', 'community', 'website', 'offline', 'other');

  if v_existing.id is not null then
    /* Re-applying after a rejection: keep the code they may already have shared. */
    update public.affiliate_partners
    set status = 'pending', status_note = null, applied_at = now(),
        full_name = v_name, phone = v_phone, city = v_city,
        state = nullif(btrim(coalesce(p ->> 'state', '')), ''),
        promo_channels = v_chan,
        audience_note = nullif(btrim(coalesce(p ->> 'audienceNote', '')), ''),
        agreed_terms_at = now(),
        pan = v_pan, gstin = nullif(v_gstin, ''),
        payout_method = v_method,
        payout_upi = nullif(v_upi, ''),
        payout_bank_acc = nullif(v_acc, ''),
        payout_bank_ifsc = nullif(v_ifsc, ''),
        payout_bank_name = nullif(btrim(coalesce(p ->> 'bankName', '')), ''),
        payout_beneficiary = coalesce(nullif(btrim(coalesce(p ->> 'beneficiary', '')), ''), v_name),
        updated_at = now()
    where id = v_existing.id
    returning * into v_partner;

    return jsonb_build_object('ok', true, 'partner', to_jsonb(v_partner), 'created', false);
  end if;

  select code into v_code from public.referral_codes where user_id = v_uid limit 1;
  if v_code is null or btrim(v_code) = '' then
    select handle into v_handle from public.profiles where id = v_uid;
    v_code := nullif(upper(regexp_replace(coalesce(v_handle, ''), '[^A-Za-z0-9]', '', 'g')), '');
  end if;
  v_code := coalesce(v_code, 'UL' || upper(substr(md5(random()::text), 1, 6)));
  while exists (select 1 from public.affiliate_partners where lower(code) = lower(v_code)) loop
    v_code := v_code || upper(substr(md5(random()::text), 1, 3));
  end loop;

  insert into public.affiliate_partners (
    user_id, code, status, full_name, phone, city, state,
    promo_channels, audience_note, agreed_terms_at,
    pan, gstin, payout_method, payout_upi, payout_bank_acc, payout_bank_ifsc,
    payout_bank_name, payout_beneficiary
  ) values (
    v_uid, v_code, 'pending', v_name, v_phone, v_city,
    nullif(btrim(coalesce(p ->> 'state', '')), ''),
    v_chan,
    nullif(btrim(coalesce(p ->> 'audienceNote', '')), ''),
    now(),
    v_pan, nullif(v_gstin, ''), v_method,
    nullif(v_upi, ''), nullif(v_acc, ''), nullif(v_ifsc, ''),
    nullif(btrim(coalesce(p ->> 'bankName', '')), ''),
    coalesce(nullif(btrim(coalesce(p ->> 'beneficiary', '')), ''), v_name)
  )
  returning * into v_partner;

  return jsonb_build_object('ok', true, 'partner', to_jsonb(v_partner), 'created', true);
end;
$$;

revoke all on function public.affiliate_apply(jsonb) from public, anon;
grant execute on function public.affiliate_apply(jsonb) to authenticated;

/* The old no-argument join would let someone in without any of the above. */
drop function if exists public.affiliate_join();

-- ---------------------------------------------------- let them edit it back --

grant update (
  payout_method, payout_upi, payout_bank_name, payout_bank_acc,
  payout_bank_ifsc, payout_beneficiary, pan, gstin,
  full_name, phone, city, state, promo_channels, audience_note,
  updated_at
) on public.affiliate_partners to authenticated;
