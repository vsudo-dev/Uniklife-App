# Uniklife — The Complete User Guide

> **Every screen, every section, from a member's point of view.**
> This guide covers the whole product as a person using it experiences it: what
> each page is, what sits on it, what you can do there, and *why it earns its
> place*. Staff/admin tooling is deliberately **out of scope** — nothing in here
> requires a platform role.

**Applies to:** the web app at `unikbiz.com` (desktop + mobile browser + installable
PWA) and the Uniklife Android app. Both run on the same account and the same data —
post from your phone, it is on the web a second later.

---

## Table of contents

**Part 0 — [Orientation](#part-0--orientation)**
· [What Uniklife is](#01-what-unikbiz-is) · [Who it's for](#02-who-its-for) · [Where it runs](#03-where-it-runs) · [The vocabulary](#04-the-vocabulary-you-need)

**Part 1 — [Getting in](#part-1--getting-in)**
· [Landing page](#11-the-landing-page-) · [Sign up](#12-sign-up-signup) · [Verify (OTP)](#13-verify-your-email-otp) · [Log in](#14-log-in-login) · [Forgot password](#15-forgot-password-forgot) · [Onboarding wizard](#16-the-onboarding-wizard) · [Invite links](#17-invite-links-icode)

**Part 2 — [Getting around](#part-2--getting-around)**
· [Desktop shell](#21-desktop-web-the-three-column-shell) · [Mobile web](#22-mobile-web-bottom-bar--create) · [Android app](#23-the-android-app-five-tabs) · [Create button](#24-the-create-button-everywhere) · [Global search](#25-global-search-k) · [Bell, theme, language](#26-the-bell-the-theme-and-the-language)

**Part 3 — [Every section, A–Z](#part-3--every-section-in-detail)**

| # | Section | Route |
|---|---|---|
| 1 | [Home / Feed](#1-home--the-feed) | `/home` |
| 2 | [Explore / Discover](#2-explore--discover) | `/explore` |
| 3 | [Marketplace](#3-marketplace) | `/marketplace` |
| 4 | [Product page](#4-product-page) | `/product/[slug]` |
| 5 | [Requirements (RFQ)](#5-requirements-rfq--the-quote-engine) | `/rfq/[id]` |
| 6 | [Business Directory](#6-business-directory) | `/directory` |
| 7 | [Business profile](#7-business-profile-public) | `/business/[slug]` |
| 8 | [My Businesses](#8-my-businesses) | `/businesses` |
| 9 | [Business Workspace](#9-business-workspace-your-back-office) | `/businesses/[slug]/workspace` |
| 10 | [The Locker](#10-the-locker) | inside Workspace |
| 11 | [Communities / Clubs](#11-communities--clubs) | `/communities` |
| 12 | [Events](#12-events) | `/events` |
| 13 | [Learning](#13-learning-the-lms) | `/learning` |
| 14 | [Messages](#14-messages) | `/messages` |
| 15 | [Notifications](#15-notifications) | `/notifications` |
| 16 | [Profile](#16-profile) | `/profile` |
| 17 | [Unik AI](#17-unik-ai) | `/ai` |
| 18 | [Analytics](#18-analytics) | `/analytics` |
| 19 | [Workspace hub](#19-workspace-hub-mobile) | `/workspace` |
| 20 | [Leaderboard](#20-leaderboard--reputation) | `/leaderboard` |
| 21 | [Invite & Earn](#21-invite--earn) | `/refer` |
| 22 | [Pricing, Plans & Billing](#22-pricing-plans--billing) | `/pricing`, `/settings/billing` |
| 23 | [Settings](#23-settings) | `/settings` |
| 24 | [Public & legal pages](#24-public--legal-pages) | `/about`, `/legal`, … |

**Part 4 — [Systems that run underneath everything](#part-4--systems-that-run-underneath-everything)**
· [Trust & verification](#41-trust--verification) · [Plans, limits & entitlements](#42-plans-limits--entitlements) · [Points & reputation](#43-points--reputation) · [Languages & translation](#44-languages--translation) · [Photos, video & files](#45-photos-video--files) · [Notifications & push](#46-notifications--push) · [Offline, PWA & sync](#47-offline-pwa--sync) · [Deep links](#48-deep-links) · [App updates](#49-app-updates-android) · [Safety & reporting](#410-safety-reporting--moderation) · [Privacy & deleting your data](#411-privacy--deleting-your-data)

**Part 5 — [How do I…? (task recipes)](#part-5--how-do-i-task-recipes)**
**Part 6 — [A–Z index](#part-6--az-index)**

---
---

# Part 0 — Orientation

## 0.1 What Uniklife is

Uniklife is a **business operating system for Indian businesses**. It is one account
that carries five things most owners currently run in five different places:

| The job | Where it used to live | Where it lives now |
|---|---|---|
| Being findable | Justdial / IndiaMART listing | **Directory** + **Business profile** |
| Buying and selling | WhatsApp groups, phone calls | **Marketplace** + **Requirements** + **Quotes** |
| Talking to people | WhatsApp | **Messages** + **Clubs** |
| Being known | LinkedIn | **Feed** + **Profile** + **Leaderboard** |
| Learning & meeting people | YouTube, random events | **Learning** + **Events** |

It is explicitly **not** a jobs board, a recruitment site, a student network or a
consumer shopping app. Everything is oriented around a business owner or a
business professional trading with other businesses.

**Why that framing matters to you:** the network is filtered by intent. The people
you meet are here to trade, supply, partner or teach — which is why a connection
here converts far better than a connection on a general social network.

## 0.2 Who it's for

- **MSME owners and manufacturers** — get listed, get found, get quotes.
- **Suppliers, distributors and traders** — a catalogue plus a lead inbox.
- **Founders and professionals** — visibility, network, and a reputation score
  built out of real trade activity rather than follower count.
- **Buyers** — post one requirement, receive competing quotes.
- **Mentors, consultants and trainers** — courses, events, communities.

## 0.3 Where it runs

| | Web | Android app |
|---|---|---|
| **Address** | `unikbiz.com` | Play Store / in-app APK update |
| **Best for** | catalogue work, workspace/CRM, analytics, long-form posting | daily feed, chat, clubs, quick quoting, camera posting |
| **Installable** | Yes — "Add to home screen" installs it as an app (PWA) with offline fallback | Yes, natively |
| **Everything shared** | Same login, same data, same notifications | Same |

There is nothing you can do on one that you cannot reach on the other, except a
handful of desktop-only conveniences (bulk catalogue editing is far more pleasant
on a big screen) and a handful of phone-only ones (camera, haptics, push, saving
media to your gallery).

## 0.4 The vocabulary you need

Six words carry most of the product. Learn these and the whole app reads plainly.

| Word | What it actually means |
|---|---|
| **Requirement** | A buying request — "I need 5,000 corrugated boxes, Hyderabad, this month." Internally called an RFQ. Suppliers reply with quotes. |
| **Quote / Quotation** | A supplier's priced answer to a requirement. It has a lifecycle: sent → accepted or declined → started → completed. |
| **Enquiry** | A lighter-weight "tell me more" on a product or business, landing in that business's Inbox. |
| **Club** | A community — a district club (one per district, official) or a topic club. Where conversation happens. |
| **Business profile** | Your company's public page. Separate from *your* personal profile. One person can own several. |
| **Trust score** | A 0–100 number, shown as a band, built from verification + real activity. Not a follower count. |

---
---

# Part 1 — Getting in

## 1.1 The landing page (`/`)

**What it is.** The public front door — the only page you see with no account.
It explains what Uniklife is, and is the page Google reads to understand the brand.

**What's on it.** A hero, feature sections, and calls to action into signup. The
layout is publisher-editable, so it changes over time without the app changing.

**What you can do.** Read, then **Get started** (signup) or **Log in**. Public
sections — Marketplace browse, Explore, Pricing, and all legal pages — are
reachable without an account.

**Why it's useful.** If you already have a session, you never see this page — you
land on the feed. It exists for the person deciding whether to join, and for
search engines, so that when a supplier googles your business name and lands on
your Uniklife page, the domain around it has substance.

## 1.2 Sign up (`/signup`)

Signup is a **wizard**, not a single form, and it is deliberately front-loaded with
the two things that matter (an account and a verified email) and back-loaded with
everything optional.

**The twelve steps:**

| # | Step | What it asks | Skippable |
|---|---|---|---|
| 1 | **Create account** | Name, email, password, phone | No |
| 2 | **Verify email** | 6-digit code sent to your inbox | No |
| 3 | **About you** | Your role — Founder, Business Owner, Consultant, Investor, Mentor… | Yes |
| 4 | **Your goals** | What you're here for — find suppliers, generate leads, mentorship, expand markets… | Yes |
| 5 | **Interests** | Topics: Sales, Finance & GST, AI, Logistics, Manufacturing… | Yes |
| 6 | **Industry** | Your primary industry | Yes |
| 7 | **Location** | State + district — this unlocks local networking | Yes |
| 8 | **Experience** | Starting out → 15+ years | Yes |
| 9 | **Your business** | Company name, size, website — all optional | Yes |
| 10 | **Expectations** | What you expect: revenue, partnerships, leads, learning | Yes |
| 11 | **Your feed** | Follow topics and businesses to seed the feed | Yes |
| 12 | **Finish** | A short "setting things up" sequence, then the app | — |

Steps 3–11 are the **personalization** half, and there is a **Skip all** on it. If
you skip or abandon halfway, your progress is remembered — the app offers to
resume from exactly where you stopped, not from zero.

**Why it's useful.** Steps 3–11 are what make the first session non-empty. A brand
new account with no answers gets a generic feed; an account that spent ninety
seconds on these gets a feed of its own district, its own trade, and requirements
it can actually quote on. It is the highest-return ninety seconds in the product.

## 1.3 Verify your email (OTP) (`/otp`)

A 6-digit code, valid for a short window, sent by email. Used in two places:

- **During signup**, to prove the address is real.
- **As a login method** — you can sign in with a code instead of a password.

**Why it's useful.** Passwords are the single biggest drop-off in Indian B2B
onboarding. Code-based login means never being locked out of your own leads
because you forgot a password on a new phone.

## 1.4 Log in (`/login`)

Email + password, **or** "send me a code" (OTP), **or** Google sign-in. A rate
limiter sits behind it — repeated failed attempts slow down rather than lock you
out permanently.

## 1.5 Forgot password (`/forgot`)

Enter your email, receive a code, set a new password. Same OTP machinery.

## 1.6 The onboarding wizard

If you skipped personalization at signup, it comes back as a **sheet on the home
feed** — the same questions, resumable, dismissible. There is also a **Complete
your profile** prompt that appears where an incomplete profile is actually costing
you something (e.g. before you send your first quote).

**Why it's useful.** It never blocks you. It appears at the moment the missing
information matters, and stays dismissed once dismissed.

## 1.7 Invite links (`/i/[code]`)

Every member has a personal invite code. Opening someone's link shows a landing
page naming who invited you, then drops into signup with the referral already
attached — so both sides get credit. See [Invite & Earn](#21-invite--earn).

---
---

# Part 2 — Getting around

## 2.1 Desktop web: the three-column shell

```
┌─────────────┬──────────────────────────────┬──────────────┐
│  SIDEBAR    │       CENTER CONTENT         │  RIGHT RAIL  │
│             │                              │              │
│  Home       │   The page you're on         │  Open        │
│  Explore    │                              │  requirements│
│  ─────────  │                              │  matching    │
│  CONNECT    │                              │  your        │
│   Messages  │                              │  catalogue   │
│   Clubs     │                              │              │
│   Events    │                              │  Upcoming    │
│  ─────────  │                              │  events      │
│  DEAL       │                              │              │
│   Market    │                              │  People to   │
│   Directory │                              │  know        │
│  ─────────  │                              │              │
│  LEARN      │                              │              │
│  GROW       │                              │              │
│   Unik AI   │                              │              │
│   Analytics │                              │              │
│  ─────────  │                              │              │
│  REWARDS    │                              │              │
│   Leaders   │                              │              │
│   Invite    │                              │              │
│  ─────────  │                              │              │
│  You: Profile / My Businesses / Settings   │              │
└─────────────┴──────────────────────────────┴──────────────┘
```

The sidebar is grouped by **what you're trying to do**, not by feature name:

- **Connect** — Messages, Clubs, Events
- **Deal** — Marketplace, Business Directory
- **Learn** — Learning
- **Grow** — Unik AI, Analytics
- **Rewards** — Leaderboard, Invite & Earn
- **You** — Profile, My Businesses, Settings

**The right rail** is not decoration — it is the highest-value real estate in the
app. It surfaces **open requirements that match your catalogue** (with the closest
fit named), **upcoming events**, and **people to know**. On a normal working day
this column is where your next deal comes from.

**Why the grouping is useful.** A destination cannot appear under "Grow" in one
menu and "Deal" in another — the same five groups drive the desktop sidebar and
the mobile hub. You learn the map once.

## 2.2 Mobile web: bottom bar + Create

Five slots: **Feed · Discover · ➕ Create · Inbox · Workspace**. The Inbox slot
carries an unread pip. Create is the raised centre button.

## 2.3 The Android app: five tabs

**Home · Clubs · ➕ Create · Messages · Profile**

- **Home** is two panes side by side that page like a card deck: **Explore** on the
  left, **For You** (the feed) on the right. Swipe between them; the capsule at the
  top tracks your finger. Fling past the feed and you land on Clubs.
- **Clubs** took the tab that Explore used to hold, because clubs are a place you
  return to daily and Explore was a list of links.
- **Create** opens the create sheet.
- **Messages** is the inbox; swipe a row left to delete (it confirms).
- **Profile** is you.

Everything else — Marketplace, Directory, Learning, Events, Analytics, Leaderboard,
Invite, Settings, Unik AI — is reached from **Explore** or the **Workspace hub**.

## 2.4 The Create button (everywhere)

One button, eight things:

| Choice | What it makes | Where it lands |
|---|---|---|
| **Business update** | A post — news, a win, a photo | Feed |
| **Requirement (RFQ)** | A buying request | Marketplace → Requirements, and suppliers' rails |
| **Achievement** | A milestone post | Feed (scores higher in points) |
| **Question** | Ask the network | Feed |
| **Product** | A catalogue item | Your catalogue + Marketplace |
| **Event** | A meetup or webinar | Events |
| **Poll** | Take the market's pulse | Feed |
| **Community** | Start a club | Clubs |

Some tiles hide depending on what's switched on platform-wide (product posting,
for instance, is a switchable surface) and on your plan.

**Why it's useful.** You never have to remember which section a thing belongs to.
You know *what you want to make*; the button knows where it goes.

## 2.5 Global search (`⌘K` / `Ctrl+K`)

One field across **people, businesses, products, communities, events and courses**.
Results are grouped by kind and route you straight to the right section. On the
phone there's a dedicated search screen with the same reach.

## 2.6 The bell, the theme and the language

- **Bell** — permanent home for notifications, in the top bar (web) and header
  (phone), with a live unread count. It is deliberately *not* duplicated in the
  sidebar.
- **Theme** — light by default, dark first-class, toggled from the top bar. The
  choice persists and applies before first paint, so there is no white flash.
- **Language** — the app chrome ships in **English, Telugu and Hindi**. Content
  translation reaches twelve: English, Telugu, Hindi, Tamil, Kannada, Malayalam,
  Marathi, Gujarati, Punjabi, Bengali, Odia and Urdu.

---
---

# Part 3 — Every section in detail

---

## 1. Home — the feed

**Route:** `/home` · **Phone:** the Home tab, right-hand pane

### What's on the screen

1. **The composer** — a single field with quick chips: Media, Requirement,
   Achievement, Poll, Event.
2. **Showcase rail** — an editorial flip-card strip at the top of the feed
   highlighting a campaign, a course, an event or a product. It disappears
   entirely when there's nothing to show, rather than sitting there empty.
3. **Five feed tabs.**
4. **Personalized rails** interleaved into the feed — products to see, people to
   connect with, requirements to quote.

### The five tabs

| Tab | What it shows | When you want it |
|---|---|---|
| **For You** | Ranked by your interests, your district, your trade, and what you've engaged with — minus what you've already seen | Default. Your daily read. |
| **Following** | Only people and businesses you follow | When you want signal, not discovery |
| **Trending** | What's moving right now across the network | Catching a conversation early |
| **Latest** | Strict reverse-chronological | When you don't want an algorithm |
| **Saved** | Everything you bookmarked | Your read-later and your reference shelf |

**A note on "seen".** A post only counts as seen once half of it has been on your
screen for a full second — scrolling past doesn't burn it. So *For You* does not
run out of content after one long scroll, and a post you genuinely didn't read can
come back.

### What a post can be

Business update · Question · Requirement (RFQ) · Achievement · Poll · Product ·
Event · Community announcement.

### What you can do on a post

| Action | Detail |
|---|---|
| **React** | Tap for a quick Like; long-press (phone) or hover (web) for the tray: **Like · Celebrate · Support · Insightful · Interested** |
| **See who reacted** | Tap the reaction summary — a sheet with filter chips per reaction |
| **Comment** | Threaded, with the author able to moderate their own post |
| **Vote** | On polls, with live results |
| **Save** | Goes to the Saved tab |
| **Share** | Copy link, share sheet, or share into a chat/club |
| **Translate** | One tap into your chosen native language (twelve supported) |
| **Edit / delete** | Your own posts, any time |
| **Report** | Scam, spam, fake business, inappropriate, copyright, fake reviews |
| **Follow** | The author or their business, straight from the byline |

Media posts carry images, video (with a proper player) and documents. Links get a
rich preview card automatically.

### Why this section is useful

The feed is the **compounding** part of Uniklife. Directory listings are passive;
posting is active. A supplier who posts a photo of a finished run once a week is
the supplier buyers remember when a requirement comes up. It also feeds the
[points system](#43-points--reputation), so consistent posting climbs your
leaderboard rank, which raises your search visibility, which brings enquiries.

The **reactions are professional on purpose** — "Insightful" and "Support" say
things a thumbs-up cannot, and they cost nothing to give.

---

## 2. Explore / Discover

**Route:** `/explore` · **Phone:** Home tab, left-hand pane (also its own screen)

On the **web**, Explore is a discovery surface: search across everything, browse
**by industry** (Manufacturing, Textiles & Apparel, Food & FMCG, IT & SaaS,
Logistics, Home & Decor, Healthcare, Finance), and then curated strips —
*Businesses to watch*, *Communities for you*, *People to connect*.

On the **phone**, Explore has been rebuilt as a **business operating desk** rather
than an app menu:

1. It greets you by name and trade (or asks you to set up a listing if you have
   none yet).
2. **Three jobs, front and centre**: **Post a requirement · Find a supplier ·
   List or sell**.
3. A **live strip** — real open requirements first, then nearby or same-trade
   businesses, then the next event. No placeholder cards; if the network is quiet,
   the strip is quiet.
4. **Go somewhere** — a dense shortcut grid to every other section.
5. **One next-step nudge** — add a business, add GST, or list a first product —
   which then steps aside.

### Why it's useful

This is the answer to "I have five minutes, what should I do?" The three jobs are
the three actions that actually move a business forward on this platform, and the
live strip means you can see whether there's anything worth your five minutes
before you commit them.

---

## 3. Marketplace

**Route:** `/marketplace` · Browsable **without an account**

Three tabs:

### 3.1 Products

A grid or list of catalogue items with price, MOQ (minimum order quantity), the
seller and their trust markers. Filter, sort, switch grid/list, and add items to a
**compare bar** to hold several side by side.

Per product you can **Enquire** (a light "tell me more") or **Get quote** (a
priced request).

### 3.2 Suppliers

Businesses, presented as cards: verification, GST status, trust score, rating,
review count, response time, city. Filterable the same way.

### 3.3 Requirements

Open buying requests from the network. Each shows the item, category, city,
budget band, how many quotes have come in already, and how long until it closes.
If you can quote, the button is right there.

> **Why "Requirements", not "RFQ"?** RFQ is procurement jargon. "Requirement" is
> the word an owner in Nizamabad already uses out loud. The URLs still say `rfq`;
> only the label changed.

### 3.4 Search that understands you

Three ways in, all on the same bar:

- **Type** — with live suggestions as you go.
- **Speak** — voice input on the search field.
- **Ask AI** — describe what you need in a sentence ("stainless steel fasteners,
  Coimbatore, under ₹80 a kilo, need 2 tonnes") and it parses the intent —
  quantity, city, budget, category — and filters against it, showing you *why*
  each result matched.

### Why this section is useful

This is the transactional heart. The three tabs map to the three sides of a trade:
**what's for sale**, **who sells it**, and **what's being bought**. Most platforms
only do the first two, which leaves buyers shouting into a void. Requirements
inverts it — you describe the need once and the market comes to you.

The compare bar matters more than it looks: B2B decisions are made on MOQ and lead
time as much as price, and those are impossible to hold in your head across six
tabs.

---

## 4. Product page

**Route:** `/product/[slug]` · Public and deep-linkable

**What's on it:** a media gallery, title and price, MOQ and specification, the
seller card with trust markers, delivery/logistics notes, reviews of the deal (not
just the product), and related items.

**What you can do:** **Request a quote** (opens a form pre-filled with the
product), **Enquire**, **Chat** with the seller (jumps into Messages with context
attached), **Share**, **Save**, **Report**, and **Rate the deal** after a
completed transaction.

**Why it's useful.** It's a page you can send to a buyer over WhatsApp and have it
look like a real listing rather than a screenshot. It carries structured data, so
it can surface in search engines — a free channel most MSMEs never get.

---

## 5. Requirements (RFQ) — the quote engine

**Routes:** `/rfq/[id]` (a single requirement), and **RFQ Studio** inside the
Marketplace for managing yours.

This is the most operationally valuable machinery in the product, so it's worth
walking end to end.

### 5.1 As a buyer

1. **Post a requirement** — from Create, from the composer chip, or from the
   Marketplace. Give the item, category, quantity, city, budget, closing date,
   and reference photos.
2. It appears in the Requirements tab and in the **right rail of every supplier
   whose catalogue matches** — that's the distribution.
3. **Quotes arrive.** Each one is a real priced answer.
4. Compare them, **accept one** or **decline with a reason**.
5. Mark the deal **started**, then **completed**.
6. **Review the counterparty** — which becomes part of their public rating.

### 5.2 As a supplier

1. Matching requirements appear in your **right rail** and in the Requirements
   tab, with the closest fit named.
2. **Send a quote.** You can **revise** it later or **withdraw** it.
3. If accepted, the deal moves through the same stages.

### 5.3 RFQ Studio

Two tabs — **Received** (requirements you posted, sub-filtered Awarded / Open /
All) and **Sent** (quotations you've given out). Edit, delete, revise, withdraw.

### 5.4 The deal roadmap

Every requirement carries a timeline with a **real date on every stage**:

```
Posted ──── Quoted ──── Decided ──── Started ──── Completed
created_at  quote sent  accepted or  work began   delivered
                        declined
                        (+ reason)
```

A stage with no timestamp is drawn as *pending* — never given a plausible-looking
invented date.

**Why the roadmap is useful.** Before it, a quote row could say "declined" or "in
progress" and tell you nothing about *when*. Now both sides can see whether a deal
has been sitting untouched for three weeks or moved yesterday — which is exactly
the information you need to decide whether to chase.

### 5.5 RFQ insights

An analysis panel on a requirement: how competitive the quotes are, where yours
sits, what's likely to win. Facts are computed from real columns; the qualitative
read is labelled as AI.

### Why this whole section is useful

It replaces the "post in six WhatsApp groups and hope" workflow with a single
addressable object that has a state, a history and an audit trail. For a buyer
that's leverage. For a supplier it's a lead source that arrives pre-qualified —
they told you the quantity, the city and the budget before you spent a minute.

---

## 6. Business Directory

**Route:** `/directory`

Three views:

### 6.1 Directory (list)

Every business, filterable by **All · Verified · Top rated · With reviews ·
Exporters · On map**. **Your own listing is always pinned first** so you can see
what a buyer sees.

### 6.2 Map

Live pins on a real map (light and dark tiles), each showing the business logo.
Tap a pin for the card, then **open in Google Maps / Apple Maps / Waze** — the
chooser respects what you actually have installed.

### 6.3 For You

AI recommendations for businesses worth knowing — **with the reason shown**. Not a
black box: it tells you why this supplier, this partner, this buyer.

### Why it's useful

The directory is the "get found" half of the platform, and the map is the half
that matters locally. B2B in India is still overwhelmingly regional — a fabricator
wants a powder-coater within forty kilometres, not the best one in the country.
The map answers that in one glance in a way a list never can.

The **Verified** and **Exporters** filters are the two that get used most: one is a
trust shortcut, the other is a capability shortcut.

---

## 7. Business profile (public)

**Route:** `/business/[slug]` · Public, indexable, shareable

Five tabs:

| Tab | Contents |
|---|---|
| **Overview** | Story, trust score, years active, rating, review count, open/closed status, response time, key facts |
| **Products** | The catalogue (hidden if product surfaces are off) |
| **Reviews** | Ratings from real counterparties after real deals |
| **Trust** | Verification level, GST status, certifications, credentials |
| **Contact** | Phone, email, website, address — each actionable (tap to call, tap to mail, tap to navigate) |

Also on the page: **business hours** with a live open/closed state, a location map,
follow, share, enquire, request a quote, and **report**.

On the phone there's an **Insights** panel: hard facts computed from the business's
own record, catalogue, reviews and team — then a clearly-labelled AI read on
strengths, gaps and opportunities. The AI is never asked to produce a number, so
every figure you see traces back to a real column.

### Why it's useful

This is your shopfront, and it's the page you put on a visiting card. The tabs are
ordered by what a stranger evaluating you actually wants: *what do you do* → *what
do you sell* → *what do others say* → *can I trust you* → *how do I reach you*.

**Business hours with a live status** is a small feature that closes a
disproportionate number of first contacts — a buyer who can see you're open right
now calls now.

---

## 8. My Businesses

**Route:** `/businesses` · Create at `/businesses/new`

Lists every business you own, with a switcher so you can act *as* a particular
business anywhere in the app.

### The create wizard — four steps

| Step | What you give |
|---|---|
| **1 · Basics** | Name, category, city, description |
| **2 · Brand** | Logo, cover, colours, links |
| **3 · Marketplace** | Whether you sell, what you sell, MOQ conventions |
| **4 · Publish** | Review and go live |

**Included profiles by plan:** Free 1 · Pro 1 · Max 3.

### Why it's useful

Separating *you* from *your business* is the structural decision the whole platform
rests on. Your personal profile carries your reputation and moves with you; the
business profile carries the catalogue, the reviews, the GST, the hours and the
team. If you run three ventures, you get three shopfronts and one identity — and
buyers reviewing "Acme Packaging" are reviewing the company, not you personally.

---

## 9. Business Workspace — your back office

**Route:** `/businesses/[slug]/workspace`

Four panels, and this is where the platform stops being a network and starts being
software you run your day on.

### 9.1 Home (dashboard)

Live stats — **Views · Engagement · Products (or Posts) · Network** — plus next
actions and a link into full analytics.

### 9.2 Catalogue

Add, edit, reorder and retire products and services. Photos, price, MOQ, specs,
variants. Item caps are per plan (Free 3 · Pro 50 · Max 250).

### 9.3 Inbox (enquiries)

Every buying signal that came in from the marketplace or your business profile,
in one queue. Respond, convert into a chat, or quote.

### 9.4 CRM

- **Open enquiries · Live requirements · Quotes exchanged** as headline numbers
- **Leads** — buying signals with their source
- **Requirements on the floor** — RFQs you can quote right now
- **Your network** — connections, pending, suggested
- **Reviews** — average rating, marketplace reviews, 4★-and-above count
- **Catalogue performance** — your products, open RFQs, saves, what's on the floor

### Why it's useful

Most MSMEs run leads out of a WhatsApp chat and a notebook. The Inbox and CRM
panels give you the two things that setup can never give: **a queue that doesn't
lose anything**, and **a number you can watch**. The CRM sits next to the catalogue
deliberately — the answer to "why are enquiries down" is usually visible one tab
across.

---

## 10. The Locker

**Inside:** Business Workspace

A **PIN-locked file store** for the documents a business cannot afford to leak —
GST certificates, MSME registration, ISO certificates, bank letters, contracts,
insurance.

**How it works:** you set a PIN. Files are unreadable until you unlock, and the
lock is enforced **in the database, not in the interface** — without an active
unlock session the files cannot be read and a download link cannot even be minted.
Failed attempts throttle and then lock out for a period.

**Why it's useful.** Every business gets asked for the same six PDFs by every new
counterparty, and they invariably live in a WhatsApp "self" chat or an email to
oneself. The Locker gives them a real home that survives a lost phone, with a lock
that isn't decorative.

---

## 11. Communities / Clubs

**Route:** `/communities` · **Phone:** the Clubs tab · A club: `/community/[slug]`

### 11.1 The hub

The hub is a **daily desk**, not a directory. It opens with:

- A greeting by name, how many clubs you're in, any open questions waiting on you,
  and the next club event
- **Your clubs** — tap to open, with **Chat** and **Ask** on each
- **Your official district club** in its own slot
- **Discover** — full-width join cards, each with a reason to join
- Search, and **All / My clubs / Discover**

**District clubs** are the backbone: one official club per district (Telangana and
Andhra Pradesh today, every district in India eventually). Because that's
hundreds of entries, the browse view is built like an index of places —
your district first, search pinned to the top, districts grouped under their state
alphabetically and collapsible, with a state colour on each row. Topic clubs, where
a cover image and a blurb actually carry information, still get cards.

### 11.2 Inside a club

| Tab | What it is |
|---|---|
| **Overview** | The room: chat, open questions and the next event, together |
| **Chat** | Live group chat — the primary button for members |
| **Discussions** | Threaded Q&A that persists, unlike chat |
| **Events** | Events hosted inside this club |
| **Members** | Who's here |
| **About** | Rules, purpose, admins (in the menu) |

Actions: **Join** (open or approval-required), **Ask** a question, **Post**,
**Share**.

### Why it's useful

Chat and discussions do different jobs and the club gives you both. Chat is where
"anyone know a good CHA in Vizag?" gets answered in four minutes. Discussions are
where "how does the new e-invoicing threshold work" stays findable in six months.

The district club is the one to actually use. It is the closest digital equivalent
to the local trade association, with none of the membership fee — and because
it's official and one-per-district, everyone in your area is in the same one
rather than scattered across nine WhatsApp groups.

---

## 12. Events

**Route:** `/events` · An event: `/event/[slug]`

Six filters: **All · Going · Hosting · Community · Online · In person**.

### An event page

- **Overview** — when, where (or format, if online), how many are going, price
- **People** — who's attending
- **Gallery** — photos
- **Organizer** — who's running it
- Facts panel: registrations, price, capacity, format, city, category
- A **countdown** as it approaches

**What you can do:** RSVP in one tap, add to calendar, share, message the
organizer. **Hosting** an event is a Create option — publish, manage
registrations, and see your attendee list.

### Why it's useful

Events are where the network converts to relationships. The **Going** and
**Hosting** filters are the two that get used: one is your calendar, one is your
dashboard. Community events being a first-class filter matters — a district club
meetup is a different animal to a national expo, and mixing them in one list
serves neither.

---

## 13. Learning (the LMS)

**Route:** `/learning` · A course: `/course/[slug]`

Six tabs:

| Tab | What it holds |
|---|---|
| **Home** | Continue where you left off, recommended, what's new |
| **Catalog** | Every published course, searchable and filterable |
| **Mine** | Enrolled courses with progress |
| **Wishlist** | Saved for later |
| **Certificates** | What you've earned |
| **Board** | The learning leaderboard |

### A course page

**Overview** (what you'll learn, who it's for, instructor) · **Curriculum**
(modules and lessons with durations) · **Resources** (downloads, templates).

### The player

A proper lesson player with **watch progress that persists across devices** —
stop on your phone at 6:12, resume on your laptop at 6:12. A **floating
mini-player** follows you around the app so a lesson keeps playing while you check
a message. On the phone, **auto-download** can be turned on so lessons are
available offline.

### Gamification

Points for lessons and completions, streaks, and a learning-specific leaderboard.

Some courses require a plan (premium LMS is a Max feature) — the requirement is
shown on the card, not discovered after you click.

### Why it's useful

The LMS is the part of the platform that's about *capability* rather than
transactions. The content is business-operator content — GST, exports, pricing,
compliance, leadership — not generic e-learning.

The mini-player and cross-device progress are what make it survive contact with a
real working day, where nobody watches forty minutes uninterrupted. And
certificates are shareable: they land on your profile and count toward your
reputation.

---

## 14. Messages

**Route:** `/messages` · A thread: `/chat/[id]`

### The inbox

A full-width list — bold name and an unread pip. On the phone, **swipe a row left**
and it follows your finger with a red Delete growing behind; release to snap open,
or fling to commit. It confirms before removing.

**Compose** opens a sheet that searches people and opens or creates the DM.

### A thread

- Text, with typing indicators and read state
- **Voice notes** — press and hold, with a live waveform
- **Photos, video and documents**
- **Quotations inline** — a real quote from the RFQ system, with **Accept /
  Counter** right in the thread
- Long-press a message to copy or delete for everyone
- A **profile panel** on the counterparty, so you can check trust and catalogue
  without leaving the conversation
- Sounds: a short whoosh on send, a quieter tick on receive

On the desktop web there's a **Messenger-style floating dock** — up to three chat
windows open over whatever page you're on, so you can quote while reading a
requirement.

### Why it's useful

The single feature that makes this better than WhatsApp for business is
**quotations inside the thread**. The negotiation and the document are in the same
place, with an audit trail, and accepting one moves the deal's real state forward
rather than being a message that says "ok done".

The floating dock is the desktop equivalent: you shouldn't have to leave a
requirement to answer a question about it.

**Plan note:** direct messaging is a paid feature (Pro and above).

---

## 15. Notifications

**Route:** `/notifications` · The bell, everywhere

Six filters: **All · Unread · Business · Marketplace · AI · Security**.

Notifications are **actionable in place** — no round trip:

| Notification | Button |
|---|---|
| Connection request | **Accept** / **Decline** |
| New requirement matching you | **Send quote** |
| Payment due | **Pay now** |
| Completed deal | **Review** |
| Message | **Chat** |
| Everything else | **View** / **Reply** |

Mark read, mark all read, or remove permanently. The bell badge tracks unread live.

### Why it's useful

Splitting **Marketplace** from **Business** from **Security** is what stops the
important thing from drowning. A security alert about a new device login should
never be three scrolls under twelve reaction notifications. And accepting a
connection or firing a quote from the list itself removes the friction that makes
people batch-ignore notifications entirely.

---

## 16. Profile

**Routes:** `/profile` (yours) · `/profile/[username]` (anyone's)

### The header

Photo, cover, name, headline, role, company, city, **trust score band**,
verification badges, connection count, and your **Uniklife journey rail** if
you're enrolled.

### Seven tabs

| Tab | What it shows |
|---|---|
| **Overview** | Summary, credentials, highlights — GST verified, exporter, deal reviews, product count, responsive seller |
| **Business** | The businesses you own, linked |
| **Posts** | Everything you've published |
| **Products** | Your catalogue |
| **Reviews** | What counterparties said after real deals |
| **Analytics** | How your profile is performing |
| **Learning** | Courses and certificates |

Contact rows (phone, email, website) each respect your privacy settings — you
choose what's public.

### The Uniklife journey

Five programmes in order, drawn as a segmented rail:

```
BOSS ──→ UBM ──→ MSGB ──→ SIP ──→ VKM
```

The palette climbs from cool to warm — slate, blue, teal, amber, violet — so
"further along" reads as "hotter" before you've read a label.

### Why it's useful

This is your reputation, and it is **built from things you actually did**: deals
completed, reviews earned, courses finished, verification passed. Follower count
is not one of the inputs. That is the difference between a profile a buyer trusts
and a profile a buyer scrolls past.

The **Reviews** tab is the one strangers read first. Everything else is a claim;
that tab is evidence.

---

## 17. Unik AI

**Route:** `/ai` · Also a floating button on the web, and `/ai` on the phone

A full conversational assistant with your business context loaded — it knows your
catalogue, your city, your industry, your enquiries.

### Six modules

| Module | What it does |
|---|---|
| **Business Advisor** | SWOT, pricing, expansion decisions |
| **Lead Generator** | Buyers matching your catalogue |
| **Profile Optimizer** | How to lift your trust score and discoverability |
| **Business Health** | Weekly pulse and what to fix |
| **Content Generator** | Posts in your own tone |
| **Idea Validator** | Stress-test a move before you make it |

### Four agents

| Agent | Its job |
|---|---|
| **Sales Agent** | Qualify open leads, draft follow-ups |
| **Marketing Agent** | Plan campaigns and a content calendar |
| **Research Agent** | Market and competitor scans |
| **Growth Agent** | A 90-day growth roadmap |

### Also

- **Conversation history**, grouped by time, renameable and deletable
- **Reference cards** — when the AI cites something from the platform (a
  requirement, a business, a course) it shows the real card, so you can act on it
- **Ask AI** embedded in Marketplace and Directory search
- **AI credits** by plan: Free 100/mo · Pro 100/mo · Max 500/mo, with top-up packs

### Why it's useful

Its value is the **context**, not the model. A generic assistant asked "should I
raise prices" gives you a framework. This one can see your catalogue, your
category's requirement flow and your review scores, and answer about your
situation. The Lead Generator and Profile Optimizer are the two that pay for
themselves fastest, because both end in a specific action inside the app.

**Where it deliberately doesn't guess:** insight panels compute every *number*
from real records and only ask the AI for the qualitative read, clearly labelled.
A figure on screen always traces to a column.

---

## 18. Analytics

**Route:** `/analytics`

**Ranges:** Today · 7D · 14D · 30D · 90D. **Export to CSV.**

### Five tabs

| Tab | What it answers |
|---|---|
| **Overview** | Total views, profile views, post engagement, posts published, plus post/product/business view splits and engagement-per-view |
| **Traffic** | Where the views came from |
| **Content** | Which posts and products performed |
| **Network** | Connection and follower movement |
| **Insights** | Notes and what to do about the numbers |

Charts switch between **Views / Engagement / Posts**, and reactions break down into
likes, comments and shares.

**Plan note:** Free has no business analytics; Pro gets basic; Max gets advanced
(including lead analytics).

### Why it's useful

**Engagement per view** is the number to watch, not total views. It tells you
whether your content is landing or merely appearing. And because Content ranks
your individual posts and products, you find out which of your listings is doing
all the work — usually not the one you'd guess — and you can then go make three
more like it.

The CSV export exists so the numbers can live in whatever sheet you already run
your business from.

---

## 19. Workspace hub (mobile)

**Route:** `/workspace` · The fifth tab on mobile web

Your business identity at the top (avatar, trust, verification, plan), live stats,
and then every destination grouped exactly as the desktop sidebar groups them:

**Connect** (Clubs, Events) · **Deal** (My Profile, Businesses, Marketplace,
Directory, For You) · **Learn** · **Grow** (Analytics, Unik AI) · **Rewards**
(Leaderboard, Invite & Earn) · **Account** (Billing & plan, Security, Language &
region, Sync & offline, Support, Settings) · **Sign out**.

Messages and Notifications are deliberately absent — they already have permanent
homes in the tab bar and the bell, and a duplicate row teaches nothing.

### Why it's useful

The phone can't carry a sidebar. This is the sidebar, as a page, with the same
grouping — so what you learned on desktop still applies.

---

## 20. Leaderboard & reputation

**Route:** `/leaderboard`

### The board

Ranked members with a podium for the top three. **Scopes** let you rank within a
peer group rather than against the whole platform: Global · Verified ·
Manufacturers · Suppliers · Mentors · Women founders · Startups · MSME ·
Community · Marketplace · Learning · Events.

### Reputation — ten weighted pillars

| Pillar | Weight |
|---|---|
| Business Growth | 16% |
| Business Influence | 14% |
| Marketplace | 14% |
| Community | 12% |
| Trust | 12% |
| Reviews | 8% |
| Learning | 8% |
| Followers | 6% |
| Events | 6% |
| AI Contribution | 4% |

Note that **Followers is 6%** — the smallest social signal in the model, and
smaller than Marketplace, Trust or Community. That is the whole philosophy in one
number.

### Achievements

Top Mentor · Top Seller · Top Manufacturer · Top Community Leader · Top Startup ·
Top Investor · Top Contributor · Top Teacher · Top Exporter · Top Innovator.

### How you earn points — published in full

| Category | Actions |
|---|---|
| **Posts & feed** | Business update **+5** · post hits 10+ reactions **+8** · meaningful comments **+3 each** (cap +15/day) · achievement **+12** |
| **Community** | Join a club **+4** · answer marked useful **+10** · daily participation **+6** · host/moderate a discussion **+15** |
| **Marketplace** | List a product **+8** · quote an RFQ **+12** · **complete a verified order +25** · receive a 4★+ review **+10** |
| **Directory** | Complete your business page **+20** · **GST/MSME verified +30** · add catalogue photos & certifications **+8** · viewed by 50 unique buyers **+5/week** |
| **Learning & events** | Complete a lesson **+4** · finish a course **+30** · register for an event **+6** · attend a live event **+15** · **host or mentor a session +40** |

### Why it's useful

The point table is published **precisely so it can be gamed in the right
direction**. The highest-value actions are hosting a session (+40), getting GST
verified (+30), finishing a course (+30) and completing a verified order (+25) —
every one of which is a thing that genuinely makes you a better counterparty.
There is no way to farm rank by posting noise.

Practically: rank feeds search visibility, which feeds enquiries. It's a
scoreboard with a payout.

---

## 21. Invite & Earn

**Route:** `/refer` · Invite landing: `/i/[code]`

Your personal invite link with one-tap sharing to **WhatsApp · Email · LinkedIn ·
More**, and three headline numbers: *what they get*, *what you earn on signup*,
*what you earn on activation*.

### Four tabs

| Tab | What it shows |
|---|---|
| **Leaderboard** | Top referrers |
| **Your referrals** | Everyone you invited and their state: Pending → Signed up → **Activated** → Rewarded (or Rejected) |
| **Earnings** | A ledger, in rupees |
| **Challenges** | Milestone rewards — e.g. a month of Premium free, a ₹2,500 bonus plus a marketplace boost, an Ambassador kit |

Rewards land on **activation**, not signup — the invitee has to actually start
using the platform.

### Why it's useful

Indian B2B runs on referral, and this just makes the existing behaviour payable.
The visible state machine is the good part: you can see that four of your invites
signed up but haven't activated, which tells you exactly who to nudge — versus a
generic "you have 12 referrals" that tells you nothing actionable.

---

## 22. Pricing, Plans & Billing

**Routes:** `/pricing` (public) · `/settings/billing`

### The three plans

| | **Free** | **Pro** — ₹499/mo · ₹4,999/yr | **Max** — ₹799/mo · ₹7,999/yr |
|---|---|---|---|
| | Everything to get online | For active founders & SMEs | Maximum functionality |
| Direct messaging | ✗ | ✓ | ✓ |
| Posts / month | 10 | 100 | Unlimited |
| Connections / month | 10 | 100 | Unlimited |
| Quotations / month | ✗ | 100 | Unlimited |
| Catalogue items | 3 | 50 | 250 |
| Storage | 100 MB | 5 GB | 20 GB |
| Max upload size | 5 MB | 50 MB | 250 MB |
| AI requests / month | ✗ | 100 | 500 |
| Business analytics | ✗ | Basic | Advanced |
| Collaborations & city clubs | ✗ | ✓ | ✓ |
| Premium LMS & events | ✗ | ✗ | ✓ |
| Verification eligibility | ✗ | ✓ | Premium |
| Search visibility | Standard | Boosted | **Highest** |
| Support | Community | Priority | Priority |
| Business profiles included | 1 | 1 | 3 |

### The pricing page

Monthly/yearly toggle with the saving shown, a full feature-comparison matrix,
add-ons, and FAQs.

**A personalized recommendation.** The page reads your *actual* usage — chats
running, quotations raised, posts published, connections made, catalogue size,
businesses owned, courses enrolled, whether you export — and recommends a plan
**with the numbers as the reason**: *"You're running 7 chats — direct messaging
needs Pro"*, *"62 catalogue items — beyond Pro's 50"*. If Free already fits you,
it says so and doesn't upsell.

### Add-ons

| Add-on | Price |
|---|---|
| AI credit pack — 5,000 extra credits | ₹499 |
| Business verification — GST + premium trust badge review | ₹999 |
| Featured listing — homepage + trending, 7 days | ₹1,499 |
| Marketplace boost — priority in search & RFQ matching | ₹799 |

### Checkout

Razorpay, with **UPI · Card · Net Banking · Wallets**. Coupon codes apply before
you pay, with the discount shown. **Upgrading mid-cycle is prorated and the figure
is shown before you commit** — same cycle at a higher tier keeps your renewal date
and charges only the difference for the days remaining; monthly-to-yearly credits
your unused month against a fresh year.

### Billing & plan (`/settings/billing`)

Current plan and status, billing cycle, next charge date, auto-pay state, live
usage meters (**AI credits · Storage · Team seats**), payment history, invoices,
and upgrade/downgrade/cancel.

### Free-access campaigns

The platform occasionally runs a **free-access campaign** — everyone gets Pro or
Max until a stated date. When one is live, a banner says which plan and until
when, and every limit, badge and quota moves with it automatically.

### Why it's useful

The proration display is the honest part: without it a dialog would quote ₹7,999
and the payment screen would then ask for ₹822, and the cheaper, correct number
would read as a bug. The usage-based recommendation is the useful part — it is the
difference between "here are three columns, good luck" and "here is the one you
need and here is the number that proves it."

---

## 23. Settings

**Route:** `/settings` — five tabs.

### 23.1 General

- **Account** — profile details, business profiles, email
- **Preferences** — notifications, toast sound, private profile, **theme**
- **Support** — Help Center
- **Sign out** (with confirmation)

### 23.2 Billing & plan

See [section 22](#22-pricing-plans--billing).

### 23.3 Security & privacy

**A security score** with a band — Fair / Good / Strong / Excellent — and three
groups:

| Group | Contents |
|---|---|
| **Login & MFA** | Email and phone verification state, passkeys, **login alerts**, recovery codes |
| **Devices** | Every active session with a friendly device name and OS, "This device" marked, revoke any of them |
| **Privacy** | Private profile · show email on profile · show phone on profile · show location · searchable in directory |

### 23.4 Language & region

App language (English / Telugu / Hindi), your **native language** for one-tap post
translation (twelve options), currency (INR, USD, EUR, GBP, AED, SGD, JPY) and
timezone (India IST, Dubai, London, New York, Singapore).

### 23.5 Sync & offline

**Background sync · Wi-Fi only · Low power mode · Auto-download learning**, plus
sync status and a manual refresh.

### Why it's useful

Two of these are more valuable than they look.

**Devices** is the one to check quarterly. Every session is listed with a real
device name, and revoking one is instant — which matters if you've ever logged in
on a shared machine at a trade fair.

**Wi-Fi only** and **Low power mode** exist because a large share of members are on
metered data and mid-range phones. Auto-download for learning is the same idea in
reverse: pull the lessons down on Wi-Fi at night, watch them on the road.

---

## 24. Public & legal pages

All of these work without an account and are search-indexable.

| Page | Route | What it's for |
|---|---|---|
| **About** | `/about` | Plain, checkable statements of who Uniklife is and what it does |
| **Contact** | `/contact` | How to reach a human — address, phone, email |
| **FAQ** | `/faq` | The questions that actually get asked |
| **Legal hub** | `/legal` | Index of all policies |
| **Terms & Conditions** | `/terms` | The agreement |
| **Privacy Policy** | `/privacy` | What is collected, why, and your rights |
| **Cancellation & Refund** | `/refund` | **14-day refund window** |
| **Delete account** | `/delete-account` | Request deletion of your account and data, without logging in |

### Why they're useful

`/delete-account` is worth calling out. It's reachable **without signing in** and
it genuinely removes your data. That's a Google Play Data Safety requirement, and
it's also the correct answer to "what happens if I want out" — the answer being a
form, not an email to support that goes unanswered.

---
---

# Part 4 — Systems that run underneath everything

## 4.1 Trust & verification

**Seven levels, one language across the whole platform:**

| Level | Meaning |
|---|---|
| 0 | Unverified |
| 1 | Email Verified |
| 2 | Phone Verified |
| 3 | Identity Verified |
| 4 | **Business Verified** |
| 5 | **Premium Verified** |
| 6 | Enterprise Verified |

Alongside it, a **0–100 trust score** shown as a band, never as a raw algorithm:

**Excellent (85+) · Very Good (70+) · Good (55+) · Average (40+) · Needs
Improvement**

Trust markers appear everywhere a business or person appears — feed bylines,
marketplace cards, directory rows, search results, chat headers. GST verification
is a first-class chip.

**Why it's useful.** Trust is the actual product. A B2B network where anyone can
claim to be a manufacturer is a lead-generation scam waiting to happen. Showing
the level *and* the band, consistently, in every context, means a buyer never has
to leave what they're doing to decide whether to take you seriously. And GST
verification is worth **+30 points** — the single largest one-time award in the
system, on purpose.

## 4.2 Plans, limits & entitlements

Everything you can do is governed by a live entitlement system rather than
hardcoded rules. Practically, that means:

- **Limits are real and enforced at the database**, so they behave identically on
  web and phone.
- **Changes take effect immediately** — an upgrade, a promotional grant or a
  campaign lands without a logout or an app update.
- **When you hit a limit, the message names the thing in plain words** ("posts",
  "direct messaging", "catalogue items") rather than an internal key.

Some whole sections — Products, Requirements, Learning — are **switchable
platform-wide**. If one is switched off, it disappears cleanly: the nav row goes,
and the group heading goes with it if it's left empty. You never see a menu item
that leads to nothing.

## 4.3 Points & reputation

See [Leaderboard](#20-leaderboard--reputation) for the full table. The key
property: **the highest-scoring actions are the ones that make you a better
counterparty**, not the ones that make you noisier.

## 4.4 Languages & translation

- **App chrome:** English, Telugu, Hindi.
- **Content translation:** twelve languages — English, Telugu, Hindi, Tamil,
  Kannada, Malayalam, Marathi, Gujarati, Punjabi, Bengali, Odia, Urdu.
- **How:** set your native language in Settings → Language & region, then tap
  **Translate** on any post.

**Why it's useful.** A Telugu-speaking fabricator and a Gujarati-speaking trader
can do business without either writing in a second language. That is a bigger deal
than it sounds — most B2B platforms in India are English-only, which quietly
excludes the majority of the market they claim to serve.

## 4.5 Photos, video & files

- **Upload from anywhere** — camera or gallery on the phone, drag-and-drop on web.
- **iPhone HEIC photos convert automatically** so they actually display.
- **Images are compressed and cropped** client-side before upload — faster for you,
  cheaper on your data.
- **Video plays properly** with adaptive streaming; on Android the app manages
  decoder limits so the feed doesn't stall.
- **Media viewer** — pinch, zoom, swipe between images; **save to gallery** on the
  phone.
- **Size and storage caps by plan:** Free 5 MB / 100 MB · Pro 50 MB / 5 GB ·
  Max 250 MB / 20 GB.

## 4.6 Notifications & push

- **In-app** — the bell, with six filters and inline actions.
- **Push** on the Android app — messages, quotes, connection requests, security
  alerts.
- **Email** for the things that matter when the app is closed.
- Controlled per-category from Settings → General → Notifications.

## 4.7 Offline, PWA & sync

- **Install the web app** to your home screen or desktop — it runs standalone with
  app shortcuts.
- **Offline fallback** — an offline page rather than a browser error, and cached
  shell so navigation still works.
- **Sync status** is visible, and refresh happens automatically when you come back
  online, return to the tab, or pull to refresh.
- **Sync controls** in Settings → Sync & offline.

## 4.8 Deep links

`unikbiz.com` URLs **open directly in the Android app** if it's installed — a
product link shared over WhatsApp lands on the product screen in the app, not in a
browser. Falls back to web cleanly if the app isn't there.

## 4.9 App updates (Android)

The app checks for updates itself and offers them in-app, with release notes. If a
version is too old to work correctly, it says so plainly rather than failing in odd
ways. Maintenance windows are announced in the app.

## 4.10 Safety, reporting & moderation

**Report** is available on posts, comments, products, businesses, communities,
events and people, with six reasons: **Scam or fraud · Spam · Fake business or
product · Inappropriate content · Copyright violation · Fake reviews**.

You can also **block**, **mute**, **leave** a club, and **delete** your own
content. Communities can be approval-required, so a club admin controls who's in.

**Why it's useful.** Fake reviews and fake businesses are the two failure modes
that kill a B2B marketplace, and both are explicit report categories rather than
buried under "other".

## 4.11 Privacy & deleting your data

- Granular privacy switches (Settings → Security & privacy): private profile, show
  email, show phone, show location, searchable in directory.
- **Delete your account** from Settings, or from `/delete-account` without logging
  in at all.
- Full Privacy Policy at `/privacy`; **14-day refund window** at `/refund`.

---
---

# Part 5 — How do I…? (task recipes)

| I want to… | Do this |
|---|---|
| **Get found by buyers** | Create a business (`/businesses/new`) → complete every field → get GST verified → list at least three products. That's +20, +30 and +8 in points and moves you into the Verified filter. |
| **Find a supplier fast** | Marketplace → **Ask AI** → describe the need in one sentence. Or Directory → **Map** if you need someone local. |
| **Get quotes instead of chasing** | Create → **Requirement**. Fill in quantity, city, budget, closing date. It goes into every matching supplier's right rail. |
| **Quote on work** | Watch the right rail on desktop, or Marketplace → **Requirements**. Send the quote; revise it if the buyer pushes back. |
| **Track a deal** | Open the requirement → the **deal roadmap** shows every stage with its real date. |
| **Keep my certificates safe** | Business Workspace → **Locker** → set a PIN → upload. |
| **Meet people near me** | Clubs → your **district club** → Chat. |
| **Know if my content is working** | Analytics → **Content** tab, and watch **engagement per view**, not total views. |
| **Learn something specific** | Learning → **Catalog** → search. Enrol; progress follows you across devices. |
| **Read a post in my language** | Settings → Language & region → set your native language. Then **Translate** on any post. |
| **Earn from my network** | `/refer` → share your link → nudge the ones stuck on "Signed up" into "Activated". |
| **Know which plan I need** | `/pricing` — the recommendation reads your real usage and shows the numbers behind it. |
| **Check nobody else is in my account** | Settings → **Security** → Devices → revoke anything you don't recognise. |
| **Leave** | Settings → delete account, or `/delete-account` without signing in. |

---
---

# Part 6 — A–Z index

| Term | Where |
|---|---|
| **About** | [Public pages](#24-public--legal-pages) |
| **Achievements** (badges) | [Leaderboard](#20-leaderboard--reputation) |
| **Add-ons** | [Pricing](#22-pricing-plans--billing) |
| **AI (Unik AI)** | [Section 17](#17-unik-ai) |
| **AI credits** | [Pricing](#22-pricing-plans--billing) |
| **Analytics** | [Section 18](#18-analytics) |
| **Ask AI** | [Marketplace](#3-marketplace), [Directory](#6-business-directory) |
| **Billing** | [Section 22](#22-pricing-plans--billing) |
| **Business hours** | [Business profile](#7-business-profile-public) |
| **Business profile** | [Section 7](#7-business-profile-public) |
| **Catalogue** | [Workspace](#9-business-workspace-your-back-office) |
| **Certificates** (learning) | [Learning](#13-learning-the-lms) |
| **Clubs / Communities** | [Section 11](#11-communities--clubs) |
| **Compare bar** | [Marketplace](#3-marketplace) |
| **Coupons** | [Pricing](#22-pricing-plans--billing) |
| **Create button** | [Part 2.4](#24-the-create-button-everywhere) |
| **CRM** | [Workspace](#9-business-workspace-your-back-office) |
| **Deal roadmap** | [Requirements](#5-requirements-rfq--the-quote-engine) |
| **Deep links** | [Part 4.8](#48-deep-links) |
| **Delete account** | [Public pages](#24-public--legal-pages), [Part 4.11](#411-privacy--deleting-your-data) |
| **Devices / sessions** | [Settings → Security](#233-security--privacy) |
| **Directory** | [Section 6](#6-business-directory) |
| **District clubs** | [Clubs](#11-communities--clubs) |
| **Enquiries** | [Workspace → Inbox](#9-business-workspace-your-back-office) |
| **Events** | [Section 12](#12-events) |
| **Explore** | [Section 2](#2-explore--discover) |
| **Feed** | [Section 1](#1-home--the-feed) |
| **For You** (directory) | [Directory](#6-business-directory) |
| **Free access campaigns** | [Pricing](#22-pricing-plans--billing) |
| **GST verification** | [Trust](#41-trust--verification) |
| **Invite & Earn** | [Section 21](#21-invite--earn) |
| **Languages** | [Part 4.4](#44-languages--translation) |
| **Leaderboard** | [Section 20](#20-leaderboard--reputation) |
| **Learning / LMS** | [Section 13](#13-learning-the-lms) |
| **Locker** | [Section 10](#10-the-locker) |
| **Login / OTP** | [Part 1](#part-1--getting-in) |
| **Map** | [Directory](#6-business-directory) |
| **Marketplace** | [Section 3](#3-marketplace) |
| **Messages** | [Section 14](#14-messages) |
| **Mini-player** | [Learning](#13-learning-the-lms) |
| **MOQ** | [Marketplace](#3-marketplace), [Product page](#4-product-page) |
| **Notifications** | [Section 15](#15-notifications) |
| **Offline** | [Part 4.7](#47-offline-pwa--sync) |
| **Onboarding** | [Part 1.6](#16-the-onboarding-wizard) |
| **Plans** | [Section 22](#22-pricing-plans--billing) |
| **Points** | [Leaderboard](#20-leaderboard--reputation) |
| **Polls** | [Feed](#1-home--the-feed) |
| **Privacy settings** | [Settings → Security](#233-security--privacy) |
| **Product page** | [Section 4](#4-product-page) |
| **Profile** | [Section 16](#16-profile) |
| **Push notifications** | [Part 4.6](#46-notifications--push) |
| **Quotes / Quotations** | [Requirements](#5-requirements-rfq--the-quote-engine), [Messages](#14-messages) |
| **Reactions** | [Feed](#1-home--the-feed) |
| **Referrals** | [Invite & Earn](#21-invite--earn) |
| **Refund policy** | [Public pages](#24-public--legal-pages) |
| **Reporting content** | [Part 4.10](#410-safety-reporting--moderation) |
| **Reputation** | [Leaderboard](#20-leaderboard--reputation) |
| **Requirements / RFQ** | [Section 5](#5-requirements-rfq--the-quote-engine) |
| **Reviews** | [Business profile](#7-business-profile-public), [Profile](#16-profile) |
| **RFQ Studio** | [Requirements](#5-requirements-rfq--the-quote-engine) |
| **Saved posts** | [Feed](#1-home--the-feed) |
| **Search** | [Part 2.5](#25-global-search-k) |
| **Security score** | [Settings → Security](#233-security--privacy) |
| **Settings** | [Section 23](#23-settings) |
| **Sign up** | [Part 1.2](#12-sign-up-signup) |
| **Sync** | [Settings → Sync](#235-sync--offline) |
| **Theme (dark/light)** | [Part 2.6](#26-the-bell-the-theme-and-the-language) |
| **Translate** | [Part 4.4](#44-languages--translation) |
| **Trust score** | [Part 4.1](#41-trust--verification) |
| **Uniklife journey** | [Profile](#16-profile) |
| **Verification** | [Part 4.1](#41-trust--verification) |
| **Voice notes** | [Messages](#14-messages) |
| **Voice search** | [Marketplace](#3-marketplace) |
| **Workspace (business)** | [Section 9](#9-business-workspace-your-back-office) |
| **Workspace hub (mobile)** | [Section 19](#19-workspace-hub-mobile) |

---

*Companion documents:*
[FRONTEND_APPS.md](FRONTEND_APPS.md) (how the apps are built) ·
[BACKEND.md](BACKEND.md) · [DATABASE.md](DATABASE.md) ·
[CHANGELOG.md](../CHANGELOG.md) (what changed, when)
