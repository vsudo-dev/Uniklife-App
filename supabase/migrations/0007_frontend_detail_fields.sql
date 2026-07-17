-- ============================================================================
--  0007_frontend_detail_fields.sql
--
--  Adds the display fields the EVENT and COMMUNITY *detail* screens show but the
--  base schema lacked, then backfills the seeded rows with the values the
--  frontend previously hardcoded in mock.ts. After `supabase db push`, the
--  DB-backed detail pages (src/lib/data.ts) render at full parity — before the
--  push they degrade gracefully (these fields render empty).
--
--  Idempotent: add-column-if-not-exists + UPDATE ... where slug = …
-- ============================================================================

-- Events: rich detail fields --------------------------------------------------
alter table events add column if not exists event_time text;   -- "10:00 AM – 6:00 PM"
alter table events add column if not exists timezone   text;   -- "IST"
alter table events add column if not exists venue       text;
alter table events add column if not exists price       text;  -- "₹999" | "Free"
alter table events add column if not exists capacity    text;  -- "1,500" | "Unlimited"
alter table events add column if not exists seats_left  text;  -- "260" | "—"
alter table events add column if not exists category    text;  -- Conference | Webinar | Expo | Networking
-- `description` already exists (used as the "about" text).

update events set
  event_time  = '10:00 AM – 6:00 PM', timezone = 'IST',
  venue       = 'Jio World Convention Centre, BKC, Mumbai',
  price       = '₹999', capacity = '1,500', seats_left = '260', category = 'Conference',
  description = 'India''s flagship gathering for MSME exporters — buyer meets, trade-finance clinics, and country pavilions. Meet verified overseas buyers, banks and logistics partners under one roof.'
where slug = 'msme-export-summit-2026';

update events set
  event_time  = '6:00 PM – 9:00 PM', timezone = 'IST',
  venue       = 'ScaleUp Studio, Indiranagar, Bengaluru',
  price       = 'Free', capacity = '200', seats_left = '20', category = 'Networking',
  description = 'An intimate, curated room of 180 founders. Structured 1:1 networking, two lightning talks, and an open mentor bar. No pitches from stage — just real conversations.'
where slug = 'founder-growth-circle-monthly-meetup';

update events set
  event_time  = '4:00 PM – 5:30 PM', timezone = 'IST',
  price       = 'Free', capacity = 'Unlimited', seats_left = '—', category = 'Webinar',
  description = 'A live, no-jargon session on GST for consumer brands — input credits, marketplace TCS, and e-invoicing. Bring your questions; CA panel answers live.'
where slug = 'gst-for-d2c-brands-live-q-a';

update events set
  event_time  = '10:00 AM – 7:00 PM', timezone = 'IST',
  venue       = 'SIECC Expo Grounds, Surat',
  price       = '₹499', capacity = '2,500', seats_left = '400', category = 'Expo',
  description = 'The largest textile sourcing floor in Gujarat — 120+ mills and suppliers, live sampling, and on-floor RFQ desks. Ideal for D2C brands and export houses sourcing fabric.'
where slug = 'textile-sourcing-expo';

-- Communities: activity + live online count -----------------------------------
alter table communities add column if not exists activity     text;  -- "34 new posts today"
alter table communities add column if not exists online_count int;   -- concurrent online members

update communities set activity = '34 new posts today',  online_count = 1200 where slug = 'surat-textile-exporters';
update communities set activity = '12 new posts today',  online_count = 2400 where slug = 'msme-manufacturers-hub';
update communities set activity = 'Meetup this Saturday', online_count = 540  where slug = 'hyderabad-business-network';
update communities set activity = null,                   online_count = 820  where slug = 'd2c-brand-builders';
update communities set activity = null,                   online_count = 1100 where slug = 'saas-founders-india';
update communities set activity = null,                   online_count = 1600 where slug = 'women-entrepreneurs-of-india';
