-- 0005_seed_demo.sql — demo content as a migration (idempotent).

-- ============================================================================
--  Uniklife V3 — seed.sql   (loaded by `supabase db reset`, after migrations)
--
--  Seeds PUBLIC content only — businesses, products, communities, courses,
--  events, challenges, live sessions. Owner/author/host FKs are left NULL
--  (all nullable) so this loads with no auth.users. User-owned data (profiles,
--  posts, messages, enrolments) is created at runtime once Auth is wired.
--  Idempotent: re-running `db reset` is safe (on conflict do nothing).
-- ============================================================================

-- Businesses -----------------------------------------------------------------
insert into businesses (name, slug, category, city, blurb, rating, review_count, response_time, years, gst, exporter, verified, trust_score) values
 ('Meraki Textiles','meraki-textiles','Textiles & Apparel','Surat','GOTS-certified organic cotton mill supplying D2C apparel brands across 14 countries.',4.9,212,'~30 min',9,true,true,true,98),
 ('Mehta Precision Works','mehta-precision-works','Precision Engineering','Rajkot','CNC turning & 5-axis machining for brass, SS and aluminium to 5-micron tolerance.',4.8,168,'~1 hr',14,true,true,true,96),
 ('Singh Packaging Industries','singh-packaging-industries','Packaging','Ludhiana','Corrugated boxes, laminates and custom retail packaging for FMCG and e-commerce.',4.6,140,'~2 hrs',18,true,false,true,92),
 ('GreenLeaf Organics','greenleaf-organics','Food & FMCG','Coimbatore','Cold-pressed oils and organic staples with NPOP certification and EU export readiness.',4.7,96,'~1 hr',6,true,true,true,94),
 ('LogiSwift Freight','logiswift-freight','Logistics','Pune','Dedicated FTL and part-load lanes across West & North India with live tracking.',4.5,88,'~40 min',5,true,false,true,90),
 ('Craftora Home Decor','craftora-home-decor','Home & Decor','Jaipur','Handcrafted ceramic and brass decor from Jaipur artisan clusters, retail-ready packaging.',4.9,74,'~45 min',4,true,true,true,98)
on conflict (slug) do nothing;

-- Products (linked to businesses by slug) -------------------------------------
insert into products (business_id, title, slug, price, unit, moq, city, rating, response_time, icon) values
 ((select id from businesses where slug='mehta-precision-works'),'Brass CNC turned components','brass-cnc-turned-components',18,'/pc','MOQ 5,000','Rajkot',4.8,'~1 hr','cog'),
 ((select id from businesses where slug='meraki-textiles'),'Organic cotton fabric (GOTS)','organic-cotton-fabric-gots',240,'/metre','MOQ 500','Surat',4.9,'~30 min','shirt'),
 ((select id from businesses where slug='singh-packaging-industries'),'Corrugated packaging boxes','corrugated-packaging-boxes',12,'/pc','MOQ 10,000','Ludhiana',4.6,'~2 hrs','box'),
 ((select id from businesses where slug='greenleaf-organics'),'Cold-pressed coconut oil','cold-pressed-coconut-oil',320,'/litre','MOQ 200','Coimbatore',4.7,'~1 hr','leaf'),
 ((select id from businesses where slug='craftora-home-decor'),'Handcrafted ceramic decor set','handcrafted-ceramic-decor-set',1450,'/set','MOQ 50','Jaipur',4.9,'~45 min','lamp'),
 ((select id from businesses where slug='meraki-textiles'),'LED high-bay lights, 150W','led-high-bay-lights-150w',2899,'/pc','MOQ 100','Ahmedabad',4.5,'~3 hrs','zap')
on conflict (slug) do nothing;

-- Communities ----------------------------------------------------------------
insert into communities (name, slug, type, category, blurb, membership, trust_score, location, founded, member_count) values
 ('Surat Textile Exporters','surat-textile-exporters','Industry','Textiles','A verified network of textile manufacturers, exporters and sourcing agents across Gujarat.','approval_required',91,'Surat, Gujarat','2021',12400),
 ('MSME Manufacturers Hub','msme-manufacturers-hub','Association','Manufacturing','India''s largest cross-sector MSME community — machinery, sourcing, compliance and schemes.','public',88,'Pan-India','2020',21200),
 ('Hyderabad Business Network','hyderabad-business-network','Location','Local','Founders, MSMEs and professionals across Hyderabad. Monthly meetups, local B2B deals, hiring.','public',86,'Hyderabad, Telangana','2022',6800),
 ('D2C Brand Builders','d2c-brand-builders','Interest','E-commerce','For consumer brand founders — performance marketing, packaging, retention and fundraising.','public',84,'Pan-India','2022',9600),
 ('SaaS Founders India','saas-founders-india','Startup','Technology','Bootstrapped and funded SaaS founders shipping from India to the world.','approval_required',90,'Pan-India','2021',8100),
 ('Women Entrepreneurs of India','women-entrepreneurs-of-india','Mentorship','Community','A mentorship-first community for women building businesses.','approval_required',93,'Pan-India','2020',15300)
on conflict (slug) do nothing;

-- Courses --------------------------------------------------------------------
insert into courses (title, slug, mentor_name, duration, level, price, is_free, rating, learner_count) values
 ('Export Documentation Masterclass','export-documentation-masterclass','Ananya Iyer','4h 20m','Intermediate',1499,false,4.7,2100),
 ('WhatsApp & Digital Marketing for MSMEs','whatsapp-digital-marketing-for-msmes','Farhan Qureshi','3h 10m','Beginner',0,true,4.5,9800),
 ('Raise Your First Round','raise-your-first-round','Meera Nair','5h 45m','Advanced',2999,false,4.8,1400),
 ('Lean Manufacturing 101','lean-manufacturing-101','R. Subramaniam','2h 50m','Beginner',999,false,4.6,3600)
on conflict (slug) do nothing;

-- Events ---------------------------------------------------------------------
insert into events (title, slug, host_name, starts_at, mode, city, attendee_count) values
 ('MSME Export Summit 2026','msme-export-summit-2026','FIEO × Uniklife','2026-07-24 10:00:00+05:30','In-person','Mumbai',1240),
 ('Founder Growth Circle — Monthly Meetup','founder-growth-circle-monthly-meetup','ScaleUp Studio','2026-07-19 18:00:00+05:30','In-person','Bengaluru',180),
 ('GST for D2C Brands — Live Q&A','gst-for-d2c-brands-live-q-a','ClearBooks','2026-07-21 16:00:00+05:30','Online',null,3400),
 ('Textile Sourcing Expo','textile-sourcing-expo','Surat Textile Exporters','2026-08-02 10:00:00+05:30','In-person','Surat',2100)
on conflict (slug) do nothing;

-- Challenges & live sessions --------------------------------------------------
insert into challenges (title, days, description, reward, participant_count) values
 ('7-Day Lead Sprint',7,'Book 10 sales conversations in a week.','Badge + ₹500 credit',2400),
 ('14-Day Content Engine',14,'Post daily and grow your audience.','Creator badge',1800),
 ('30-Day Revenue Push',30,'Grow monthly revenue by 20%.','Certificate',3100),
 ('90-Day Export Launch',90,'Land your first export order.','Gold badge + feature',940)
on conflict do nothing;

insert into live_sessions (title, host_name, starts_at, is_live) values
 ('AMA: Cracking export finance','Ananya Iyer','2026-07-13 18:00:00+05:30',true),
 ('Landing pages that convert','Kavya Reddy','2026-07-14 11:00:00+05:30',false),
 ('GST for D2C brands — live Q&A','ClearBooks','2026-07-18 16:00:00+05:30',false)
on conflict do nothing;
