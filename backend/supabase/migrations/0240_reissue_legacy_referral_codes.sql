-- ============================================================================
--  0240 — reissue the last pre-UNIK referral code, carrying its attribution
--
--  0239 reformatted referral codes to `UNIK-{HANDLE}-{4}` and deleted any
--  pre-existing code that nothing referenced. One survived that guard:
--  `UNIKBIZADM-3E3B`, the platform owner's, because a `referral_invites` row
--  pointed at it and 0239 treated a live attribution as worth more than a
--  consistent prefix.
--
--  That was the right default and the wrong outcome here: the owner's handle
--  has since become `uniklife`, so the code was quoting a brand that no longer
--  exists, on the one account most likely to be used in a demo.
--
--  WHAT 0239 WOULD HAVE GOT WRONG
--
--  Its guard only checked `referral_invites`. Scanning every text column in
--  `public` for the literal turns up THREE holders:
--
--      referral_codes.code      (1)
--      referral_invites.code    (1)
--      affiliate_partners.code  (1)
--
--  Deleting or renaming the code without `affiliate_partners` would have
--  silently detached the owner's partner record from their referral identity.
--  So this migration renames rather than deletes, and updates all three in one
--  transaction.
--
--  Written as a loop over every non-conforming code rather than as a hardcoded
--  update, so it stays correct if it is ever re-run or if another legacy code
--  turns up in a restored backup.
-- ============================================================================

begin;

do $mig$
declare
  r record;
  fresh text;
  handle_part text;
  tries int;
begin
  for r in
    select rc.user_id, rc.code as old_code, p.handle
      from public.referral_codes rc
      left join public.profiles p on p.id = rc.user_id
     where rc.code not like 'UNIK-%'
  loop
    handle_part := upper(regexp_replace(coalesce(r.handle, ''), '[^a-zA-Z0-9]', '', 'g'));
    handle_part := left(handle_part, 12);

    tries := 0;
    loop
      tries := tries + 1;
      if length(handle_part) < 3 or tries > 3 then
        fresh := 'UNIK-' || public.unik_token(6);
      else
        fresh := 'UNIK-' || handle_part || '-' || public.unik_token(4);
      end if;
      exit when not exists (select 1 from public.referral_codes where code = fresh);
      if tries > 50 then
        raise exception 'could not allocate a replacement for %', r.old_code;
      end if;
    end loop;

    -- Order matters only for readability; all three land in one transaction.
    update public.referral_codes   set code = fresh where user_id = r.user_id;
    update public.referral_invites set code = fresh where code = r.old_code;
    update public.affiliate_partners set code = fresh where code = r.old_code;

    raise notice 'reissued % -> % (user %)', r.old_code, fresh, r.user_id;
  end loop;
end
$mig$;

commit;
