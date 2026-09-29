"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Database,
  Eye,
  EyeOff,
  FileText,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Save,
  Video,
  Zap,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { toast } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead } from "./widgets";

/* ----------------------------- types & constants ---------------------------- */

type Provider = "supabase" | "r2" | "bunny";

const MASK = "••••••••";

const PROVIDERS: {
  id: Provider;
  label: string;
  short: string;
  hint: string;
}[] = [
  { id: "supabase", label: "Built-in storage", short: "Built-in", hint: "Built-in (default)" },
  { id: "r2", label: "Cloudflare R2", short: "R2", hint: "S3-compatible" },
  { id: "bunny", label: "Bunny.net", short: "Bunny", hint: "Edge + CDN" },
];

const KINDS = [
  { key: "route_image" as const, label: "Images", hint: "jpg · png · webp · avif", icon: ImageIcon },
  { key: "route_gif" as const, label: "GIFs", hint: "animated", icon: ImageIcon },
  { key: "route_video" as const, label: "Videos", hint: "mp4 · mov · webm", icon: Video },
  { key: "route_doc" as const, label: "Documents", hint: "pdf · files", icon: FileText },
];

type Config = {
  r2_account_id: string;
  r2_access_key_id: string;
  r2_secret_access_key: string;
  r2_bucket: string;
  r2_public_base_url: string;
  r2_private_bucket: string;
  r2_private_base_url: string;
  bunny_storage_zone: string;
  bunny_access_key: string;
  bunny_hostname: string;
  bunny_pull_zone_url: string;
  route_image: Provider;
  route_gif: Provider;
  route_video: Provider;
  route_doc: Provider;
};

const EMPTY: Config = {
  r2_account_id: "",
  r2_access_key_id: "",
  r2_secret_access_key: "",
  r2_bucket: "",
  r2_public_base_url: "",
  r2_private_bucket: "",
  r2_private_base_url: "",
  bunny_storage_zone: "",
  bunny_access_key: "",
  bunny_hostname: "storage.bunnycdn.com",
  bunny_pull_zone_url: "",
  route_image: "supabase",
  route_gif: "supabase",
  route_video: "supabase",
  route_doc: "supabase",
};

function asProvider(v: unknown): Provider {
  return v === "r2" || v === "bunny" ? v : "supabase";
}

function normalizeConfig(raw: Record<string, unknown> | null | undefined): Config {
  const r = raw ?? {};
  return {
    r2_account_id: String(r.r2_account_id ?? ""),
    r2_access_key_id: String(r.r2_access_key_id ?? ""),
    r2_secret_access_key: String(r.r2_secret_access_key ?? ""),
    r2_bucket: String(r.r2_bucket ?? ""),
    r2_public_base_url: String(r.r2_public_base_url ?? ""),
    r2_private_bucket: String(r.r2_private_bucket ?? ""),
    r2_private_base_url: String(r.r2_private_base_url ?? ""),
    bunny_storage_zone: String(r.bunny_storage_zone ?? ""),
    bunny_access_key: String(r.bunny_access_key ?? ""),
    bunny_hostname: String(r.bunny_hostname || "storage.bunnycdn.com"),
    bunny_pull_zone_url: String(r.bunny_pull_zone_url ?? ""),
    route_image: asProvider(r.route_image),
    route_gif: asProvider(r.route_gif),
    route_video: asProvider(r.route_video),
    route_doc: asProvider(r.route_doc),
  };
}

function isMasked(v: string) {
  return v === MASK || (v.length > 0 && /^•+$/.test(v));
}

function isSet(v: string) {
  return v.trim().length > 0 && !isMasked(v) ? true : isMasked(v);
}

function r2Ready(c: Config) {
  return !!(c.r2_account_id.trim() && isSet(c.r2_access_key_id) && isSet(c.r2_secret_access_key) && c.r2_bucket.trim() && c.r2_public_base_url.trim());
}

function bunnyReady(c: Config) {
  return !!(c.bunny_storage_zone.trim() && isSet(c.bunny_access_key) && c.bunny_pull_zone_url.trim());
}

/** Private Locker storage needs the R2 credentials AND a dedicated private bucket. */
function privateReady(c: Config) {
  return !!(c.r2_account_id.trim() && isSet(c.r2_access_key_id) && isSet(c.r2_secret_access_key) && c.r2_private_bucket.trim());
}

function providerReady(c: Config, p: Provider) {
  if (p === "supabase") return true;
  if (p === "r2") return r2Ready(c);
  return bunnyReady(c);
}

function providerLabel(p: Provider) {
  return PROVIDERS.find((x) => x.id === p)?.short ?? p;
}

/* --------------------------------- section --------------------------------- */

export function StorageSection() {
  const [cfg, setCfg] = useState<Config>(EMPTY);
  const [saved, setSaved] = useState<Config>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      setReady(false);
      setLoadError("Service is not configured in this environment.");
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await supabase.functions.invoke("storage", {
        body: { action: "get-config" },
      });
      if (error) {
        setReady(false);
        setLoadError(error.message || "Storage function is not reachable.");
        setCfg(EMPTY);
        setSaved(EMPTY);
        return;
      }
      if (data?.error) {
        setReady(false);
        setLoadError(String(data.error));
        setCfg(EMPTY);
        setSaved(EMPTY);
        return;
      }
      const next = normalizeConfig(data?.config as Record<string, unknown>);
      setCfg(next);
      setSaved(next);
      setReady(true);
    } catch (e) {
      setReady(false);
      setLoadError((e as Error).message || "Failed to load storage settings.");
      setCfg(EMPTY);
      setSaved(EMPTY);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const set = <K extends keyof Config>(k: K, v: Config[K]) =>
    setCfg((c) => ({ ...c, [k]: v }));

  const dirty = useMemo(() => {
    // Treat empty secret fields as "keep existing" so focusing a masked input
    // doesn't mark the form dirty until a real value is typed.
    const canon = (c: Config): Config => ({
      ...c,
      r2_access_key_id: c.r2_access_key_id === "" && isSet(saved.r2_access_key_id) ? MASK : c.r2_access_key_id,
      r2_secret_access_key:
        c.r2_secret_access_key === "" && isSet(saved.r2_secret_access_key) ? MASK : c.r2_secret_access_key,
      bunny_access_key: c.bunny_access_key === "" && isSet(saved.bunny_access_key) ? MASK : c.bunny_access_key,
    });
    return JSON.stringify(canon(cfg)) !== JSON.stringify(canon(saved));
  }, [cfg, saved]);

  const routeWarnings = useMemo(() => {
    return KINDS.filter((k) => !providerReady(cfg, cfg[k.key])).map((k) => k.label);
  }, [cfg]);

  const r2Ok = r2Ready(cfg);
  const bunnyOk = bunnyReady(cfg);
  const externalRoutes = KINDS.filter((k) => cfg[k.key] !== "supabase").length;

  async function save() {
    if (!supabase) return;
    if (routeWarnings.length > 0) {
      toast(
        `Routing set to incomplete providers: ${routeWarnings.join(", ")}. Configure credentials or switch routes.`,
        "info",
      );
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke("storage", {
        body: { action: "save-config", config: cfg },
      });
      if (error || data?.error) {
        toast(data?.error ?? "Could not save — is the storage function deployed?", "danger");
        return;
      }
      const next = normalizeConfig(data?.config as Record<string, unknown>);
      setCfg(next);
      setSaved(next);
      setReady(true);
      setLoadError(null);
      toast("Storage settings saved", "success");
    } catch (e) {
      toast((e as Error).message || "Save failed", "danger");
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    setCfg(saved);
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-ink-3">
        <Loader2 className="size-6 animate-spin text-brand" />
        <p className="text-[13px] font-medium">Loading storage settings…</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="Object storage"
        sub="Route uploads to built-in storage, Cloudflare R2, or Bunny.net. Secrets stay on the server."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading || saving}>
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
              Reload
            </button>
            {dirty ? (
              <button type="button" className={btn("soft", "sm")} onClick={reset} disabled={saving}>
                Discard
              </button>
            ) : null}
            <button
              type="button"
              className={btn("primary", "sm")}
              onClick={() => void save()}
              disabled={saving || !dirty || !ready}
            >
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
              Save
            </button>
          </div>
        }
      />

      {/* Status strip */}
      {!ready && loadError ? (
        <div className="card flex flex-wrap items-start gap-3 border border-warning/30 bg-warning/5 p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning/10 text-warning">
            <AlertTriangle className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold">Storage gateway offline</p>
            <p className="mt-0.5 text-[12px] text-ink-2">
              {loadError} Deploy with{" "}
              <code className="rounded bg-card-2 px-1.5 py-0.5 font-mono text-[11px]">
                supabase functions deploy storage
              </code>{" "}
              and ensure the <code className="rounded bg-card-2 px-1 font-mono text-[11px]">storage_settings</code>{" "}
              table exists.
            </p>
          </div>
          <button type="button" className={btn("soft", "sm")} onClick={() => void load()}>
            <RefreshCw className="size-3.5" /> Retry
          </button>
        </div>
      ) : (
        <div className="card flex flex-wrap items-center gap-3 border border-success/25 bg-success/5 p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success/10 text-success">
            <CheckCircle2 className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
              Gateway connected
              <Pill tone="success">Live</Pill>
              {dirty ? <Pill tone="warning">Unsaved changes</Pill> : <Pill tone="muted">Up to date</Pill>}
            </p>
            <p className="text-[11px] text-ink-3">
              Uploads go through the <code className="rounded bg-card-2 px-1">storage</code> edge function — keys never
              reach the browser.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Default provider" value="Built-in" icon={Database} tone="brand" />
        <Kpi
          label="Cloudflare R2"
          value={r2Ok ? "Ready" : "Not set"}
          icon={Cloud}
          tone={r2Ok ? "success" : "muted"}
        />
        <Kpi
          label="Bunny.net"
          value={bunnyOk ? "Ready" : "Not set"}
          icon={Zap}
          tone={bunnyOk ? "success" : "muted"}
        />
        <Kpi
          label="Custom routes"
          value={`${externalRoutes}/4`}
          icon={HardDrive}
          tone={externalRoutes > 0 ? "info" : "muted"}
        />
      </div>

      {/* Cloudflare R2 */}
      <Panel
        title="Cloudflare R2"
        sub="S3-compatible object storage with your own CDN or r2.dev public URL"
        action={
          <div className="flex items-center gap-1.5">
            <StatusPill ok={r2Ok} okLabel="Public: on" badLabel="Public: incomplete" />
            <Pill tone={privateReady(cfg) ? "success" : "muted"}>
              {privateReady(cfg) ? "Locker: on" : "Locker: off"}
            </Pill>
          </div>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Account ID"
            value={cfg.r2_account_id}
            onChange={(v) => set("r2_account_id", v)}
            placeholder="e.g. a1b2c3d4e5f6…"
            disabled={!ready}
          />
          <Field
            label="Bucket"
            value={cfg.r2_bucket}
            onChange={(v) => set("r2_bucket", v)}
            placeholder="uniklife-media"
            disabled={!ready}
          />
          <SecretField
            label="Access Key ID"
            value={cfg.r2_access_key_id}
            onChange={(v) => set("r2_access_key_id", v)}
            placeholder="R2 API token access key"
            disabled={!ready}
            serverHasValue={isSet(saved.r2_access_key_id)}
          />
          <SecretField
            label="Secret Access Key"
            value={cfg.r2_secret_access_key}
            onChange={(v) => set("r2_secret_access_key", v)}
            placeholder="R2 API token secret"
            disabled={!ready}
            serverHasValue={isSet(saved.r2_secret_access_key)}
          />
          <Field
            label="Public base URL"
            value={cfg.r2_public_base_url}
            onChange={(v) => set("r2_public_base_url", v)}
            placeholder="https://storage.uniklife.dev"
            hint="Custom domain (e.g. storage.uniklife.dev) or https://&lt;id&gt;.r2.dev. https:// is added automatically if omitted; no trailing slash. This is what every public image/video URL is built from."
            className="sm:col-span-2"
            disabled={!ready}
          />
          <Field
            label="Private bucket (Locker)"
            value={cfg.r2_private_bucket}
            onChange={(v) => set("r2_private_bucket", v)}
            placeholder="uniklife-media-private"
            hint="Separate bucket with NO public access — PIN-gated Locker files. Leave blank to keep Locker files in built-in storage."
            disabled={!ready}
          />
          <Field
            label="Private base URL"
            value={cfg.r2_private_base_url}
            onChange={(v) => set("r2_private_base_url", v)}
            placeholder="https://private.uniklife.dev"
            hint="Domain for the private bucket. Private files are still served via short-lived signed links; https:// is added automatically."
            disabled={!ready}
          />
        </div>
      </Panel>

      {/* Bunny */}
      <Panel
        title="Bunny.net Storage"
        sub="Edge storage zone + pull zone CDN for global delivery"
        action={<StatusPill ok={bunnyOk} okLabel="Configured" badLabel="Incomplete" />}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Storage zone"
            value={cfg.bunny_storage_zone}
            onChange={(v) => set("bunny_storage_zone", v)}
            placeholder="uniklife"
            disabled={!ready}
          />
          <Field
            label="Storage hostname"
            value={cfg.bunny_hostname}
            onChange={(v) => set("bunny_hostname", v)}
            placeholder="storage.bunnycdn.com"
            hint="Region host if needed: ny.storage.bunnycdn.com, sg.…, etc."
            disabled={!ready}
          />
          <SecretField
            label="Storage password (AccessKey)"
            value={cfg.bunny_access_key}
            onChange={(v) => set("bunny_access_key", v)}
            placeholder="Bunny storage password"
            className="sm:col-span-2"
            disabled={!ready}
            serverHasValue={isSet(saved.bunny_access_key)}
          />
          <Field
            label="Pull zone URL (CDN)"
            value={cfg.bunny_pull_zone_url}
            onChange={(v) => set("bunny_pull_zone_url", v)}
            placeholder="https://uniklife.b-cdn.net"
            hint="Public CDN base used in returned media URLs — no trailing slash"
            className="sm:col-span-2"
            disabled={!ready}
          />
        </div>
      </Panel>

      {/* Routing */}
      <Panel
        title="Media routing"
        sub="Choose which provider stores each file type. Built-in storage is always available."
        action={
          routeWarnings.length > 0 ? (
            <Pill tone="warning">
              <AlertTriangle className="size-3" /> {routeWarnings.length} incomplete
            </Pill>
          ) : (
            <Pill tone="success">
              <CheckCircle2 className="size-3" /> Routes OK
            </Pill>
          )
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {KINDS.map((k) => {
            const provider = cfg[k.key];
            const ok = providerReady(cfg, provider);
            const Icon = k.icon;
            return (
              <div
                key={k.key}
                className={cn(
                  "rounded-xl border p-3.5 transition",
                  ok ? "border-line bg-card-2/40" : "border-warning/35 bg-warning/5",
                )}
              >
                <div className="mb-3 flex items-start gap-2.5">
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-xl",
                      ok ? "bg-card text-ink-2" : "bg-warning/10 text-warning",
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[13px] font-bold">{k.label}</p>
                      <Pill tone={ok ? (provider === "supabase" ? "muted" : "brand") : "warning"}>
                        {providerLabel(provider)}
                      </Pill>
                    </div>
                    <p className="text-[11px] text-ink-3">{k.hint}</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {PROVIDERS.map((p) => {
                    const active = provider === p.id;
                    const pOk = providerReady(cfg, p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={!ready}
                        onClick={() => set(k.key, p.id)}
                        className={cn(
                          "rounded-lg border px-2 py-2 text-center transition",
                          active
                            ? "border-brand bg-brand/10 text-brand shadow-soft"
                            : "border-line bg-card text-ink-2 hover:bg-card-2",
                          !pOk && p.id !== "supabase" && !active && "opacity-60",
                          !ready && "cursor-not-allowed opacity-50",
                        )}
                        title={pOk ? p.label : `${p.label} — credentials incomplete`}
                      >
                        <span className="block text-[12px] font-bold">{p.short}</span>
                        <span className="mt-0.5 block text-[9px] font-medium text-ink-3">
                          {p.id === "supabase" ? "Default" : pOk ? "Ready" : "Setup"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {!ok ? (
                  <p className="mt-2 flex items-start gap-1.5 text-[11px] text-warning">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    Finish {providerLabel(provider)} credentials or switch route before relying on uploads.
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </Panel>

      {/* Sticky save bar when dirty */}
      {dirty && ready ? (
        <div className="sticky bottom-4 z-20 flex items-center justify-between gap-3 rounded-2xl border border-line bg-card/95 p-3 shadow-lift backdrop-blur">
          <div className="min-w-0 pl-1">
            <p className="text-[13px] font-bold">Unsaved changes</p>
            <p className="truncate text-[11px] text-ink-3">
              {routeWarnings.length
                ? `Warning: ${routeWarnings.join(", ")} route to incomplete providers`
                : "Routing & credentials will apply to new uploads"}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" className={btn("ghost", "sm")} onClick={reset} disabled={saving}>
              Discard
            </button>
            <button type="button" className={btn("primary", "sm")} onClick={() => void save()} disabled={saving}>
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
              Save settings
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* --------------------------------- bits ------------------------------------ */

function StatusPill({ ok, okLabel, badLabel }: { ok: boolean; okLabel: string; badLabel: string }) {
  return <Pill tone={ok ? "success" : "muted"}>{ok ? okLabel : badLabel}</Pill>;
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  hint,
  className,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="text-[12px] font-semibold text-ink-2">{label}</span>
      <input
        className="input h-10 w-full"
        type="text"
        autoComplete="off"
        spellCheck={false}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint ? <span className="block text-[10px] text-ink-3">{hint}</span> : null}
    </label>
  );
}

function SecretField({
  label,
  value,
  onChange,
  placeholder,
  className,
  disabled,
  /** True when a secret was present on last successful load/save (mask or known). */
  serverHasValue,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  serverHasValue?: boolean;
}) {
  const [reveal, setReveal] = useState(false);
  const masked = isMasked(value);
  const entered = value.length > 0 && !masked;
  const status = masked
    ? "Saved on server"
    : entered
      ? "New value (will replace)"
      : serverHasValue
        ? "Keep existing on save"
        : "Not set";

  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-ink-2">{label}</span>
        <span
          className={cn(
            "text-[10px] font-semibold",
            masked || entered ? "text-success" : serverHasValue ? "text-ink-2" : "text-ink-3",
          )}
        >
          {status}
        </span>
      </span>
      <div className="relative">
        <input
          className="input h-10 w-full pr-10 font-mono text-[12px]"
          type={reveal && !masked ? "text" : "password"}
          autoComplete="new-password"
          spellCheck={false}
          value={value}
          placeholder={
            serverHasValue || masked
              ? "Leave blank to keep current secret"
              : placeholder
          }
          disabled={disabled}
          onFocus={() => {
            // Clear mask so the admin can type a replacement secret.
            if (isMasked(value)) onChange("");
          }}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => {
            // Restore mask when they leave empty and a server secret still exists.
            if (value === "" && serverHasValue) onChange(MASK);
          }}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled || masked || !value}
          onClick={() => setReveal((v) => !v)}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1.5 text-ink-3 transition hover:bg-card-2 hover:text-ink disabled:opacity-40"
          aria-label={reveal ? "Hide secret" : "Show secret"}
        >
          {reveal ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      <span className="block text-[10px] text-ink-3">
        Secrets never leave the server. Empty values keep the stored key on save.
      </span>
    </label>
  );
}
