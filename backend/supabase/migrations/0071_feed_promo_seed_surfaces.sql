-- ============================================================================
--  Uniklife — 0071_feed_promo_seed_surfaces.sql
--  1. Add per-surface visibility (desktop / mobileApp / mobileWeb) to the
--     feed_promo config so the same showcase can be shown/hidden per surface.
--  2. Seed the 5 starter flip cards IF the live config has none — the row was
--     seeded with `"cards": []` in 0009, which made the rail render nothing on
--     the web home and show an empty admin editor.
--  Both steps are non-destructive: surfaces are only added when missing and
--  cards are only seeded when the array is empty, so admin edits are preserved.
-- ============================================================================

update system_settings s
set
  value =
    -- (a) ensure `surfaces` exists (default: on everywhere)
    (case
       when s.value ? 'surfaces' then s.value
       else s.value || '{"surfaces":{"desktop":true,"mobileApp":true,"mobileWeb":true}}'::jsonb
     end)
    -- (b) seed starter cards only when the config currently has none
    || (case
          when coalesce(jsonb_array_length(s.value -> 'cards'), 0) = 0 then
            jsonb_build_object(
              'cards',
              '[
                {"id":"fc1","title":"Source smarter","subtitle":"Verified suppliers · live RFQs","backText":"Browse catalogues, send enquiries, and close deals with GST-verified partners across India.","imageUrl":"","accent":"#F59E0B","badge":"MARKET","ctaLabel":"Open marketplace","linkKind":"marketplace","href":"/marketplace","enabled":true,"order":0},
                {"id":"fc2","title":"Grow your circle","subtitle":"Communities that convert","backText":"Join industry groups, post wins, and meet buyers who already speak your category language.","imageUrl":"","accent":"#10B981","badge":"NETWORK","ctaLabel":"Explore communities","linkKind":"community","href":"/communities","enabled":true,"order":1},
                {"id":"fc3","title":"Unik AI brief","subtitle":"Insights in your pocket","backText":"Ask Unik AI for supplier shortlists, outreach drafts, and market pulse — native to your workspace.","imageUrl":"","accent":"#7C3AED","badge":"AI","ctaLabel":"Open Unik AI","linkKind":"page","href":"/ai","enabled":true,"order":2},
                {"id":"fc4","title":"Export masterclass","subtitle":"Learning · 45 min","backText":"Ship your first export order with GST, paperwork, and buyer readiness covered in one tight session.","imageUrl":"","accent":"#4F46E5","badge":"LEARN","ctaLabel":"Start learning","linkKind":"learning","href":"/learning","enabled":true,"order":3},
                {"id":"fc5","title":"MSME Summit","subtitle":"Events near you","backText":"Reserve a seat at the next Uniklife expo — meet buyers, demo products, and book factory visits.","imageUrl":"","accent":"#EC4899","badge":"LIVE","ctaLabel":"View events","linkKind":"event","href":"/events","enabled":true,"order":4}
              ]'::jsonb
            )
          else '{}'::jsonb
        end),
  updated_at = now()
where s.key = 'feed_promo';
