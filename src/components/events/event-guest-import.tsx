"use client";

/**
 * Add people to an event the way Luma does: search a member, or paste a
 * spreadsheet of emails / handles. Unknown keys are reported, never invented.
 */

import { useMemo, useState } from "react";
import { Loader2, Upload, UserPlus, Users } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { parseCsv } from "@/lib/csv";
import { importEventGuests } from "@/lib/events";
import { searchProfiles, type ProfileHit } from "@/lib/community-ops";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

const KEY_HEADERS = new Set(["email", "e-mail", "handle", "username", "id", "user", "user_id", "member"]);

function keysFromCsv(text: string): string[] {
  const table = parseCsv(text);
  if (!table.header.length) return [];
  const header = table.header.map((h) => h.trim().toLowerCase());
  const idx = header.findIndex((h) => KEY_HEADERS.has(h));
  if (idx >= 0) {
    return table.rows.map((r) => (r[idx] || "").trim()).filter(Boolean);
  }
  // No recognised header — take the first column, skipping a header-looking first row.
  const firstCol = [
    table.header[0],
    ...table.rows.map((r) => r[0] || ""),
  ]
    .map((v) => v.trim())
    .filter(Boolean);
  const looksLikeHeader = KEY_HEADERS.has(firstCol[0]?.toLowerCase() ?? "");
  return looksLikeHeader ? firstCol.slice(1) : firstCol;
}

export function EventGuestImport({
  eventId,
  onImported,
}: {
  eventId: string;
  onImported?: () => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ProfileHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [paste, setPaste] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [lastMissing, setLastMissing] = useState<string[]>([]);

  const pasteCount = useMemo(
    () =>
      paste
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean).length,
    [paste],
  );

  async function runSearch(value: string) {
    setQ(value);
    if (value.trim().length < 2) {
      setHits([]);
      return;
    }
    setSearching(true);
    const rows = await searchProfiles(value, 8);
    setHits(rows);
    setSearching(false);
  }

  async function importKeys(keys: string[]) {
    if (!keys.length) {
      toast("Nothing to import", "info");
      return;
    }
    setBusy(true);
    const res = await importEventGuests(eventId, keys);
    setBusy(false);
    setLastMissing(res.missing);
    if (res.error) {
      toast(res.error, "danger");
      return;
    }
    const bits = [
      res.added ? `${res.added} added` : null,
      res.already ? `${res.already} already going` : null,
      res.missing.length ? `${res.missing.length} not found` : null,
    ].filter(Boolean);
    toast(bits.join(" · ") || "No changes", res.added ? "success" : "info");
    if (res.added) {
      setPaste("");
      setQ("");
      setHits([]);
      onImported?.();
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[12px] font-bold text-ink">Add guests</p>
        <p className="text-[11px] text-ink-3">
          Search a member, or import a list of emails and handles. They are marked as going.
          Accounts that do not exist yet are skipped — this is not the user importer.
        </p>
      </div>

      <div className="relative">
        <Users className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-3" />
        <input
          className="w-full rounded-xl border border-line bg-card px-3 py-2 pl-9 text-sm text-ink placeholder:text-ink-3 focus:border-events focus:outline-none"
          value={q}
          onChange={(e) => void runSearch(e.target.value)}
          placeholder="Search by name, email or company"
        />
        {searching ? (
          <Loader2 className="absolute top-1/2 right-3 size-3.5 -translate-y-1/2 animate-spin text-ink-3" />
        ) : null}
      </div>

      {hits.length > 0 ? (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
          {hits.map((hit) => (
            <li key={hit.id} className="flex items-center gap-2.5 px-3 py-2">
              <Avatar name={hit.name} src={hit.avatarUrl} size={32} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold text-ink">{hit.name}</p>
                <p className="truncate text-[11px] text-ink-3">
                  {[hit.email, hit.company].filter(Boolean).join(" · ")}
                </p>
              </div>
              <button
                type="button"
                disabled={adding === hit.id}
                onClick={() => {
                  setAdding(hit.id);
                  void importKeys([hit.email || hit.id]).finally(() => setAdding(null));
                }}
                className={btn("soft", "sm")}
              >
                {adding === hit.id ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <UserPlus className="size-3.5" />
                )}
                Add
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="space-y-2 rounded-xl border border-dashed border-line bg-card-2/40 p-3">
        <p className="text-[11px] font-bold text-ink-2">Import from a sheet</p>
        <textarea
          className="min-h-24 w-full resize-y rounded-xl border border-line bg-card px-3 py-2 text-[12px] text-ink placeholder:text-ink-3 focus:border-events focus:outline-none"
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder={"email,handle\npriya@firm.in,priya\narjun@co.in"}
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className={cn(btn("soft", "sm"), "cursor-pointer")}>
            <Upload className="size-3.5" />
            Choose CSV
            <input
              type="file"
              accept=".csv,text/csv,text/plain"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                const text = await file.text();
                setPaste(text);
              }}
            />
          </label>
          <button
            type="button"
            disabled={busy || pasteCount === 0}
            onClick={() => {
              const fromCsv = keysFromCsv(paste);
              const keys = fromCsv.length ? fromCsv : paste.split(/[\n,;]+/);
              void importKeys(keys);
            }}
            className={cn(btn("primary", "sm"), busy && "opacity-60")}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />}
            Import{pasteCount ? ` · ${pasteCount}` : ""}
          </button>
        </div>
      </div>

      {lastMissing.length > 0 ? (
        <p className="text-[11px] leading-relaxed text-warning">
          Not on Uniklife yet: {lastMissing.slice(0, 8).join(", ")}
          {lastMissing.length > 8 ? ` +${lastMissing.length - 8}` : ""}. Import them as members first, then retry.
        </p>
      ) : null}
    </div>
  );
}
