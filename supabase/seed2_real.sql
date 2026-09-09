-- ============================================================================
--  Uniklife V3 — seed2_real.sql
--  Real content data referencing the REAL auth users (run setup-auth.mjs first).
--  Idempotent-ish: deletes its own rows before inserting. Uses handle lookups.
-- ============================================================================

create or replace function pid(h text) returns uuid language sql stable as
  $$ select id from profiles where handle = h $$;

-- 1. Enrich the auto-created profiles
update profiles set role='Founder & CEO', company='Unik Ventures', city='Hyderabad', verified=true, trust_score=92, trust_level=5, response_time='~30 min', bio='Building India''s Business Operating System.', languages='{English,Telugu}' where handle='venu-kalyan';
update profiles set role='Founder', company='Meraki Textiles', city='Surat', verified=true, trust_score=94, trust_level=4 where handle='priya-sharma';
update profiles set role='Director', company='Mehta Precision Works', city='Rajkot', verified=true, trust_score=91, trust_level=4 where handle='arjun-mehta';
update profiles set role='CEO', company='GreenLeaf Organics', city='Coimbatore', verified=true, trust_score=89, trust_level=4 where handle='kavya-reddy';
update profiles set role='Co-founder', company='LogiSwift Freight', city='Pune', trust_score=84, trust_level=2 where handle='rohan-kulkarni';
update profiles set role='Principal Mentor', company='ScaleUp Studio', city='Bengaluru', verified=true, trust_score=96, trust_level=5 where handle='ananya-iyer';
update profiles set role='Managing Director', company='Singh Packaging Industries', city='Ludhiana', verified=true, trust_score=88, trust_level=4 where handle='vikram-singh';
update profiles set role='Founder', company='Craftora Home Decor', city='Jaipur', trust_score=82, trust_level=2 where handle='neha-gupta';
update profiles set role='Head of Sourcing', company='UrbanKart Retail', city='Indore', verified=true, trust_score=90, trust_level=4 where handle='sandeep-verma';

-- 2. Link businesses to their real owners
update businesses set owner_id=pid('priya-sharma')  where slug='meraki-textiles';
update businesses set owner_id=pid('arjun-mehta')   where slug='mehta-precision-works';
update businesses set owner_id=pid('vikram-singh')  where slug='singh-packaging-industries';
update businesses set owner_id=pid('kavya-reddy')   where slug='greenleaf-organics';
update businesses set owner_id=pid('rohan-kulkarni') where slug='logiswift-freight';
update businesses set owner_id=pid('neha-gupta')    where slug='craftora-home-decor';

-- 3. RFQs (real buyers)
delete from rfqs where buyer_id in (select id from profiles);
insert into rfqs (buyer_id, title, category, city, budget, quantity, status, quote_count, closes_at) values
 (pid('sandeep-verma'), 'GOTS organic cotton fabric — 5,000 m/month', 'Textiles', 'Indore', '₹11–12L / month', '5,000 m/month', 'open', 14, now() + interval '2 days'),
 (pid('rohan-kulkarni'), 'Brass inserts M4–M8 — 50,000 pcs', 'Engineering', 'Pune', '₹6.5–8 / pc', '50,000 pcs', 'open', 22, now() + interval '5 days'),
 (pid('venu-kalyan'), 'Dedicated 32-ft trucks, Pune → Delhi NCR weekly', 'Logistics', 'Pune', '₹58k / trip', 'Weekly lane', 'open', 9, now() + interval '1 day');

-- 4. Posts (the live feed)
delete from posts where author_id in (select id from profiles);
insert into posts (author_id, kind, text, visibility, like_count, comment_count, share_count, created_at) values
 (pid('sandeep-verma'), 'requirement', 'Looking for GOTS-certified organic cotton fabric suppliers — 5,000 m/month for our new D2C label. GST-verified mills only, samples first. Indore or ship pan-India.', 'public', 48, 23, 6, now() - interval '35 minutes'),
 (pid('priya-sharma'), 'achievement', 'Milestone: Meraki Textiles just shipped our first fully-organic container to the EU 🎉 14 countries and counting. Grateful to every buyer who trusted a Surat mill to go global.', 'public', 214, 45, 18, now() - interval '2 hours'),
 (pid('ananya-iyer'), 'update', 'Mentored 12 founders this month on export pricing. The #1 mistake: quoting FOB without knowing your true landed cost. Join my Thursday session — link in profile.', 'public', 132, 28, 11, now() - interval '4 hours'),
 (pid('arjun-mehta'), 'question', 'Fellow machinists: anyone running 5-axis on brass at 5-micron tolerance in high humidity? Seeing seasonal drift in Rajkot. What''s your thermal compensation setup?', 'public', 56, 34, 3, now() - interval '6 hours'),
 (pid('kavya-reddy'), 'update', 'NPOP + EU organic dual certification done ✅ GreenLeaf''s cold-pressed oils are now export-ready. DM for distributor pricing — first 10 partners get launch margins.', 'public', 98, 19, 9, now() - interval '9 hours'),
 (pid('venu-kalyan'), 'update', 'Unik Ventures is scaling exports this quarter — new packaging line live, 2 pilot buyers onboarded in the EU. Building in public, ask me anything.', 'public', 76, 14, 5, now() - interval '1 day');

-- 5. Notifications for the admin user (real, RLS-gated to them)
delete from notifications where user_id = pid('venu-kalyan');
insert into notifications (user_id, type, text, actor_id, actions, priority, count, read, created_at) values
 (pid('venu-kalyan'), 'payment', 'Payment failed for your Uniklife Pro renewal. Update your UPI to avoid interruption.', null, '{pay}', 'critical', null, false, now() - interval '8 minutes'),
 (pid('venu-kalyan'), 'business', '12 suppliers responded to your RFQ “Brass inserts M4–M8”.', null, '{view}', 'important', 12, false, now() - interval '20 minutes'),
 (pid('venu-kalyan'), 'business', 'UrbanKart Retail accepted your quotation QT-2841 — start the order.', pid('sandeep-verma'), '{chat,view}', 'important', null, false, now() - interval '35 minutes'),
 (pid('venu-kalyan'), 'security', 'New login from Chrome on Windows · Hyderabad. Was this you?', null, '{review}', 'critical', null, false, now() - interval '1 hour'),
 (pid('venu-kalyan'), 'ai', 'Unik AI found 5 buyers matching your LED catalogue.', null, '{review}', null, null, false, now() - interval '2 hours'),
 (pid('venu-kalyan'), 'marketplace', '3 new quotes on your RFQ “Corrugated packaging boxes”.', null, '{view}', null, 3, false, now() - interval '3 hours'),
 (pid('venu-kalyan'), 'connection', 'Priya Sharma accepted your connection request.', pid('priya-sharma'), '{}', null, null, true, now() - interval '4 hours'),
 (pid('venu-kalyan'), 'connection', 'Rohan Kulkarni wants to connect — 23 mutual connections.', pid('rohan-kulkarni'), '{connect}', null, null, false, now() - interval '5 hours'),
 (pid('venu-kalyan'), 'community', '5 businesses viewed your profile from Surat Textile Exporters.', null, '{view}', null, 5, true, now() - interval '6 hours'),
 (pid('venu-kalyan'), 'learning', 'Your certificate for “GST Compliance Bootcamp” is ready.', null, '{view}', null, null, true, now() - interval '8 hours'),
 (pid('venu-kalyan'), 'event', 'MSME Export Summit 2026 — your seat is confirmed.', null, '{}', null, null, true, now() - interval '1 day'),
 (pid('venu-kalyan'), 'system', 'GST verification renewed successfully. Trust score updated.', null, '{}', null, null, true, now() - interval '2 days');

-- 6. A real conversation: Venu ↔ Arjun (the brass-inserts negotiation)
do $$
declare cid uuid;
begin
  delete from conversations where id in (select conversation_id from conversation_participants where user_id = pid('venu-kalyan'));
  insert into conversations (is_group, last_message, last_message_at) values (false, 'For a quarterly commitment — yes. Revising the quote now 🙌', now() - interval '5 minutes') returning id into cid;
  insert into conversation_participants (conversation_id, user_id, unread_count) values (cid, pid('venu-kalyan'), 2), (cid, pid('arjun-mehta'), 0);
  insert into messages (conversation_id, sender_id, kind, body, created_at) values
   (cid, pid('arjun-mehta'), 'text', '{"text":"Namaste Venu ji! Thanks for the RFQ on brass inserts."}', now() - interval '28 minutes'),
   (cid, pid('arjun-mehta'), 'text', '{"text":"We can hold 5-micron tolerance on the M6 line. Sharing a formal quotation."}', now() - interval '27 minutes'),
   (cid, pid('arjun-mehta'), 'quote', '{"ref":"QT-2841","item":"Brass CNC turned inserts (M6)","terms":"25,000 pcs × ₹16.40","total":"₹4,10,000 + GST","lead":"18 days"}', now() - interval '26 minutes'),
   (cid, pid('venu-kalyan'), 'text', '{"text":"Looks close. Can we do ₹15.80 if we commit 25k per quarter?"}', now() - interval '18 minutes'),
   (cid, pid('arjun-mehta'), 'text', '{"text":"For a quarterly commitment — yes. Revising the quote now 🙌"}', now() - interval '5 minutes');
end $$;

drop function pid(text);
