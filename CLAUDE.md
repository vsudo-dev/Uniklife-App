# Unikbiz — working agreements

## Always update the changelog

**Every** implementation, change or fix made in **any** session must be recorded in
[`CHANGELOG.md`](CHANGELOG.md) before the work is reported as done. This is not
optional and does not need to be asked for each time.

Rules:

- **Newest first.** New entries go at the **top** of the file, directly under the
  header block — never appended at the bottom.
- **One section per session day**, headed `## YYYY-MM-DD — <short headline>`.
  If a section for today already exists, add to it rather than starting a second.
- Group the body under the headings that apply: `### Added`, `### Changed`,
  `### Fixed`, `### Security`, `### Database`, `### Removed`.
- Say **what changed and why**, in product terms a non-author can follow — not a
  restatement of the diff. Name the real cause when fixing something.
- List **`### Key files`** touched, and any migration applied
  (`supabase/migrations/00NN_name.sql`) with a note on whether it was pushed.
- Mobile releases get their version and `versionCode`
  (e.g. `Release 1.1.84 (86)`).

The changelog is the project's memory. If it is not in there, it did not happen.

## Markdown is the record — never build a PDF unless asked

Documentation, reports, summaries and corrections go into **`.md` files in the
repository**, never into a generated PDF.

- **Do not build, rebuild or regenerate a PDF unless the user explicitly asks for
  one in that message.** Not as a convenience, not to keep an existing PDF in
  step, not because a document was corrected.
- When something already delivered as a PDF turns out to be wrong or incomplete,
  record the correction in `CHANGELOG.md` (and in the relevant `.md` doc). Leave
  the PDF alone until the user asks for a fresh one.
- The same applies to any other generated binary deliverable — docx, pptx, xlsx,
  images. Markdown first; a binary only on request.
