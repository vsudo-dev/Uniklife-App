"use client";

import { useEffect, useMemo, useState } from "react";
import type { SubmissionScope } from "@uniklife/tracker-core";
import { useSubmit, useTrackerConfig } from "@uniklife/tracker-data";
import { Button, Sheet, X } from "./primitives";

type Draft = { file: File; url: string };

export type SubmitSheetProps = {
  open: boolean;
  onClose: () => void;
  /** Preselected scope. When both proofs are enabled the member can switch. */
  scope: SubmissionScope;
  week?: number;
  day?: number;
  habitKey?: string | null;
  onDone?: (id: string) => void;
};

/**
 * The one submit surface for weekly and daily proof.
 *
 * Lands on the week / day it was opened for (never week 1 by default), Close
 * closes the sheet rather than the page, and the scope is shown explicitly so
 * a member always knows which proof they are sending.
 */
export function SubmitSheet(props: SubmitSheetProps) {
  const { features } = useTrackerConfig();
  const [scope, setScope] = useState<SubmissionScope>(props.scope);
  const [note, setNote] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const { submit, busy, progress, error, clearError } = useSubmit(scope);

  useEffect(() => {
    if (props.open) {
      setScope(props.scope);
      setNote("");
      setDrafts([]);
      clearError();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.open, props.scope, props.week, props.day]);

  useEffect(() => () => drafts.forEach((d) => URL.revokeObjectURL(d.url)), [drafts]);

  const canSwitch = features.weeklyProof && features.dailyProof && props.week != null && props.day != null;
  const title = useMemo(() => (scope === "weekly" ? `Week ${props.week} proof` : `Day ${props.day} proof`), [scope, props.week, props.day]);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = Array.from(list)
      .slice(0, 10 - drafts.length)
      .map((file) => ({ file, url: URL.createObjectURL(file) }));
    setDrafts((d) => [...d, ...next]);
  }

  return (
    <Sheet open={props.open} onClose={props.onClose} title={title}>
      {canSwitch && (
        <div className="tk-tabs" role="tablist">
          <button type="button" role="tab" className="tk-tab" data-on={scope === "weekly"} onClick={() => setScope("weekly")}>
            Weekly
          </button>
          <button type="button" role="tab" className="tk-tab" data-on={scope === "daily"} onClick={() => setScope("daily")}>
            Daily
          </button>
        </div>
      )}
      <div className="tk-col">
        <textarea className="tk-textarea" placeholder={scope === "weekly" ? "What did you do this week? Numbers, results, one learning." : "What did you do today?"} value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="tk-files">
          {drafts.map((d, i) => (
            <div key={d.url} className="tk-file">
              {d.file.type.startsWith("image/") ? <img src={d.url} alt="" /> : d.file.type.startsWith("video/") ? <video src={d.url} muted /> : <span>{d.file.name}</span>}
              <button type="button" aria-label="Remove" onClick={() => setDrafts((all) => all.filter((_, j) => j !== i))}>
                <X size={12} />
              </button>
            </div>
          ))}
          {drafts.length < 10 && (
            <label className="tk-file" style={{ cursor: "pointer" }}>
              + Add
              <input type="file" multiple hidden accept="image/*,video/*,.pdf" onChange={(e) => addFiles(e.target.files)} />
            </label>
          )}
        </div>
        {error && <div className="tk-error">{error}</div>}
        {progress && (
          <div className="tk-muted">
            Uploading {progress.done}/{progress.total}…
          </div>
        )}
        <div className="tk-row" style={{ justifyContent: "flex-end" }}>
          <Button onClick={props.onClose} disabled={busy}>
            Close
          </Button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={async () => {
              const r = await submit({
                note,
                files: drafts.map((d) => ({ file: d.file, name: d.file.name, contentType: d.file.type })),
                week: props.week,
                day: props.day,
                habitKey: props.habitKey ?? null,
              });
              if (r) {
                props.onDone?.(r.id);
                props.onClose();
              }
            }}
          >
            {busy ? "Sending…" : "Submit for review"}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
