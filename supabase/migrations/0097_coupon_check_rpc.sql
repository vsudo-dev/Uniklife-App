-- Validating a coupon without handing out the coupon list.
--
-- The checkout dialog validated codes by selecting from billing_coupons directly,
-- which worked because the table's read policy was `true`. That policy meant anyone,
-- signed in or not, could read EVERY row: every unreleased code and its discount,
-- and `allowed_emails` — the addresses of the customers a private coupon was issued
-- to. The client also pulled the whole table on every check just to find one row.
--
-- So: one function that answers "is this code usable, and what does it take off",
-- and nothing else. It resolves the code server-side, checks the same rules the
-- checkout function enforces, and returns only the outcome.
--
-- Identity is taken from auth.uid()/auth.jwt() inside the function, never from
-- arguments, so a caller cannot ask "would this coupon work for someone else" and
-- cannot claim to be an allowed email.
--
-- This is a PREVIEW. It grants nothing and reserves nothing; the checkout function
-- re-validates from scratch before any money moves and is the only thing that can
-- actually apply a discount. Divergence between the two costs the customer a
-- confusing dialog, never a wrong charge.

create or replace function public.p_coupon_check(
  p_code   text,
  p_plan    text,
  p_amount  numeric
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c            public.billing_coupons;
  v_uid        uuid  := auth.uid();
  v_email      text  := lower(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', ''));
  v_amount     numeric := greatest(0, coalesce(p_amount, 0));
  v_used       integer;
  v_discount   numeric;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in to use a coupon');
  end if;

  select * into c
    from public.billing_coupons
   where upper(code) = upper(btrim(coalesce(p_code, '')))
   limit 1;

  -- Deliberately the same message for "no such code" and "inactive": distinguishing
  -- them tells someone probing codes which ones exist.
  if c.id is null or c.active is not true then
    return jsonb_build_object('ok', false, 'error', 'Invalid coupon code');
  end if;

  if c.applies_to is not null and c.applies_to <> 'all' and c.applies_to <> p_plan then
    return jsonb_build_object('ok', false, 'error', 'Coupon not valid for this plan');
  end if;
  if c.expires_at is not null and c.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'Coupon has expired');
  end if;
  if c.starts_at is not null and c.starts_at > now() then
    return jsonb_build_object('ok', false, 'error', 'Coupon not active yet');
  end if;
  if c.max_uses is not null and coalesce(c.uses, 0) >= c.max_uses then
    return jsonb_build_object('ok', false, 'error', 'Coupon usage limit reached');
  end if;

  if c.allowed_emails is not null and array_length(c.allowed_emails, 1) > 0 then
    if v_email = '' or not (
      select bool_or(lower(e) = v_email) from unnest(c.allowed_emails) as e
    ) then
      -- Same wording as an unknown code: confirming that a restricted coupon exists
      -- is itself a leak.
      return jsonb_build_object('ok', false, 'error', 'Invalid coupon code');
    end if;
  end if;

  if coalesce(c.max_uses_per_user, 0) > 0 then
    select count(*) into v_used
      from public.coupon_redemptions
     where coupon_id = c.id and user_id = v_uid;
    if v_used >= c.max_uses_per_user then
      return jsonb_build_object('ok', false, 'error', 'You have already used this coupon');
    end if;
  end if;

  v_discount := case
    when c.kind = 'percent' then least(v_amount, round(v_amount * (c.value / 100.0)))
    else least(v_amount, round(c.value))
  end;

  return jsonb_build_object(
    'ok', true,
    'id', c.id,
    'code', c.code,
    'kind', c.kind,
    'value', c.value,
    'applies_to', coalesce(c.applies_to, 'all'),
    'expires_at', c.expires_at,
    'discount', v_discount,
    'final_amount', greatest(0, v_amount - v_discount)
  );
end;
$$;

revoke all on function public.p_coupon_check(text, text, numeric) from public;
grant execute on function public.p_coupon_check(text, text, numeric) to authenticated, service_role;

-- With the preview in place, the table itself no longer needs to be public. Staff
-- keep full read for the admin screen via the existing p_coupons_write policy
-- (FOR ALL covers SELECT).
drop policy if exists p_coupons_read on public.billing_coupons;

create policy p_coupons_read on public.billing_coupons
  for select
  using ((select is_platform_staff()));
