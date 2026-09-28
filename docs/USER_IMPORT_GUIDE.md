# User import guide — Excel / CSV

Admin → Users → **Import**. Download **Template (opens in Excel)**, fill one row
per member, upload, run **Dry run**, fix what it reports, then **Import**.

- Only **name** and **email** are required. Delete any column you don't need.
- A blank cell never overwrites existing data, so re-importing a corrected
  sheet is safe. Members are matched by email and never duplicated.
- Keep the first row as the header. Save as **.xlsx** or **CSV (UTF-8)**.

## Columns

| Column | Required | What it does | Example |
|---|---|---|---|
| `name` | **Yes** | Full name shown on the profile | `Ravi Kumar` |
| `email` | **Yes** | Login address. Unique per member | `ravi@kumartraders.in` |
| `phone` | No | Mobile number | `9876543210` |
| `business_name` | No | Creates or updates the member's business page | `Kumar Traders` |
| `business_type` | No | Kind of business | `Wholesale` |
| `city` | No | Member's city | `Kochi` |
| `district` | No | Joins the district's official community (if that option is ticked and the community exists) | `Ernakulam` |
| `uniklife_journey` | No | Member level: `BOSS`, `UBM`, `MSGB`, `SIP` or `VKM`. Blank = BOSS. Decides courses/events/posts they see and auto-joins that level's cohort group and announcements channel. A misspelling fails the row | `UBM` |
| `groups` | No | Extra chat groups/channels to join, by existing name (see lists below), comma separated. Unknown names are reported, not created | `Vijayawada, Hyderabad Hub` |
| `communities` | No | Communities to join, by name (see lists below), comma separated. Joining a community also joins its chat group. Unknown names are reported | `Hyderabad Hub` |
| `state` | No | Profile state | `Kerala` |
| `country` | No | Profile country | `India` |
| `headline` | No | One line under the name (designation / role) | `Founder, Kumar Traders` |
| `about` | No | Profile "About" text | `Spice wholesaler for 15 years supplying 200+ retailers.` |
| `website` | No | Personal link (LinkedIn etc.) | `https://linkedin.com/in/ravikumar` |
| `languages` | No | Comma-separated list | `Malayalam, English, Hindi` |
| `skills` | No | Comma-separated list | `Sourcing, Distribution` |
| `interests` | No | Comma-separated list | `Exports, Franchising` |
| `business_description` | No | Business page description | `Wholesale spices and dry fruits.` |
| `business_address` | No | Business page address | `12 MG Road, Kochi 682011` |
| `business_phone` | No | Business contact number | `04841234567` |
| `business_email` | No | Business contact email (not the login) | `sales@kumartraders.in` |
| `business_website` | No | Business website | `https://kumartraders.in` |
| `gstin` | No | 15-character GSTIN; also shows the GST badge | `32ABCDE1234F1Z5` |
| `msme` | No | `yes` or `no` | `yes` |
| `exporter` | No | `yes` or `no` | `no` |
| `years_in_business` | No | Whole number only | `15` |

## Valid names (live on 2026-09-27)

The import dialog's **Valid names** button downloads the current list as a
CSV, always up to date. Use that list whenever you create new groups or
communities. Matching ignores capital letters and extra spaces, and a normal
hyphen matches the en dash in "Medchal–Malkajgiri".

### Member levels — `uniklife_journey`
`BOSS` · `UBM` · `MSGB` · `SIP` · `VKM` (blank = BOSS)

Each level automatically joins **that level's** cohort group and
announcements channel. **Don't** put these in `groups`:

| Level | Cohort group (automatic) | Announcements channel (automatic) |
|---|---|---|
| BOSS | BOSS cohort | BOSS announcements |
| UBM | UBM cohort | UBM announcements |
| MSGB | MSGB cohort | MSGB announcements |
| SIP | SIP cohort | SIP announcements |
| VKM | VKM cohort | VKM announcements |

### Official district communities — `district` (or `communities`)
Each one has its own chat group with the same name. Putting the district in
`district` (with "Add each user to their district's official community"
ticked) joins both the community and its chat.

- Adilabad
- Alluri Sitharama Raju
- Anakapalli
- Ananthapuramu
- Annamayya
- Bapatla
- Bhadradri Kothagudem
- Chittoor
- East Godavari
- Eluru
- Guntur
- Hanumakonda
- Hyderabad
- Jagitial
- Jangaon
- Jayashankar Bhupalpally
- Jogulamba Gadwal
- Kakinada
- Kamareddy
- Karimnagar
- Khammam
- Komaram Bheem Asifabad
- Konaseema
- Krishna
- Kurnool
- Mahabubabad
- Mahabubnagar
- Mancherial
- Medak
- Medchal–Malkajgiri
- Mulugu
- Nagarkurnool
- Nalgonda
- Nandyal
- Narayanpet
- Nirmal
- Nizamabad
- Palnadu
- Parvathipuram Manyam
- Peddapalli
- Prakasam
- Rajanna Sircilla
- Rangareddy
- Sangareddy
- Siddipet
- Sri Potti Sriramulu Nellore
- Srikakulam
- Suryapet
- Tirupati
- Vijayawada
- Vikarabad
- Visakhapatnam
- Vizianagaram
- Wanaparthy
- Warangal
- West Godavari
- Yadadri Bhuvanagiri
- YSR Kadapa

### Other communities — `communities`
- Hyderabad Hub

### Chat groups and channels — `groups`
Every community above has a chat group with the same name, and those can be
used in `groups` too. Joining the **community** is usually better, because
it gives the member both the community and its chat. There are no other
stand-alone groups or channels yet besides the automatic level ones. Create
any extra group or channel in the admin first, then use its exact name.

### Rules that make rows fail or get skipped
- Missing name, or an email that isn't an address → row fails.
- Level not one of BOSS / UBM / MSGB / SIP / VKM → row fails (blank is fine).
- The same email twice in the file → only the first row is used.
- `groups`, `communities` or `district` that matches nothing → the member is
  still imported; the dry run lists the names to fix.
- `msme` / `exporter` other than yes/no, or `years_in_business` that isn't a
  number → that cell is ignored, the row still imports.

## Welcome email (tick box in the import dialog)
- **Off (default):** nobody is emailed. Tell members to open app.uniklife.com
  or the app, enter their email, type the code they receive, then set a
  password.
- **One-time setup:** the server secret `INTERNAL_FUNCTION_SECRET` must be
  set (Supabase → Edge Functions → Secrets). Without it the import refuses to
  start with the tick box on and says why, instead of silently sending nothing.
- **On:** each **new** member gets their email, a one-time temporary password
  and the sign-in link. On first sign-in they must choose their own password.
  About 50 emails a minute — 4,000 members ≈ 1.5 hours; keep the tab open.

## Building the sheet with Claude or ChatGPT

1. Export your source data (old CRM, Google Form, WhatsApp list, registration
   sheet) to Excel or CSV.
2. **Remove anything you don't want shared with an AI service** (Aadhaar, PAN,
   bank details). Use your organisation's approved AI account for member data.
3. Upload the file with the prompt below.
4. Download the result, open it in Excel, spot-check 10–20 rows.
5. Import it, and run the **Dry run** first.

For thousands of rows, ask the AI to **write and run code** (ChatGPT data
analysis, or Claude with file analysis) instead of retyping rows. Retyping
rows by hand causes dropped and invented data at this size.

### Prompt (copy as-is)

```
I am attaching a spreadsheet of members. Convert it into a CSV for bulk import
with EXACTLY these columns, in this order, header row first:

name,email,phone,business_name,business_type,city,district,uniklife_journey,groups,communities,state,country,headline,about,website,languages,skills,interests,business_description,business_address,business_phone,business_email,business_website,gstin,msme,exporter,years_in_business

Process the whole file with code (pandas), not by retyping rows. Rules:
- One output row per person. Keep EVERY person; never invent or guess data.
  If a value is not in the source, leave the cell empty.
- name: trim spaces, Title Case. email: trim, lowercase. Rows without a valid
  email go to a separate "needs_fixing.csv" with the reason, not the main file.
- If the same email appears more than once, keep one row and merge
  non-empty values; list the duplicates in needs_fixing.csv.
- phone / business_phone: digits only; for Indian mobiles keep the 10 digits
  (drop +91 / 0 prefix).
- uniklife_journey: only BOSS, UBM, MSGB, SIP or VKM (uppercase). Map obvious
  variants (e.g. "boss program" -> BOSS). Anything unclear -> leave empty and
  list it in needs_fixing.csv. Do NOT guess a level.
- district: must be one of these exact names, otherwise empty and listed in
  needs_fixing.csv: <PASTE THE DISTRICT LIST>.
- communities: only these names: <PASTE THE COMMUNITY LIST>. Several ->
  comma separated. groups: only these names: <PASTE THE GROUP LIST>.
  Anything else -> leave out and list in needs_fixing.csv.
- district / city / state: correct obvious spelling mistakes of Indian place
  names, otherwise keep as given.
- languages, skills, interests: comma separated, each item Title Case.
- msme, exporter: only "yes" or "no", otherwise empty.
- years_in_business: whole number only, otherwise empty.
- gstin: uppercase, no spaces, must be 15 characters, otherwise empty.
- website / business_website: full URL starting with https://.
- headline: max ~80 characters (designation or role). about /
  business_description: keep the source text; do not write new marketing text.
- Output UTF-8 CSV. Then tell me: total rows in, rows out, rows in
  needs_fixing.csv, and a count per uniklife_journey value.
```

Paste the lists from **Valid names** (or the lists above) into the placeholders.
Delete a rule if you don't use that column.
