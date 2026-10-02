"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bot,
  Building2,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
  Save,
  Search,
  Share2,
  Sparkles,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import {
  absoluteFromSeo,
  defaultSeoSettings,
  fetchSeoSettings,
  saveSeoSettings,
  type SeoSettings,
} from "@/lib/seo";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Kpi, Panel, SectionHead } from "./widgets";

export function SeoAdmin() {
  const [form, setForm] = useState<SeoSettings>(defaultSeoSettings());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const s = await fetchSeoSettings();
    setForm(s);
    setDirty(false);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function patch<K extends keyof SeoSettings>(key: K, value: SeoSettings[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  }

  async function save() {
    if (!form.siteUrl.trim()) {
      toast("Site URL is required", "danger");
      return;
    }
    setSaving(true);
    const { error } = await saveSeoSettings({
      ...form,
      siteUrl: form.siteUrl.trim().replace(/\/$/, ""),
    });
    setSaving(false);
    if (error) {
      toast(error, "danger");
      return;
    }
    setDirty(false);
    toast("SEO settings published", "success");
  }

  function copy(text: string, label: string) {
    void navigator.clipboard?.writeText(text).then(
      () => toast(`${label} copied`, "success"),
      () => toast("Could not copy", "danger"),
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading SEO settings…
      </div>
    );
  }

  const sitemapUrl = absoluteFromSeo(form, "/sitemap.xml");
  const robotsUrl = absoluteFromSeo(form, "/robots.txt");
  const llmsUrl = absoluteFromSeo(form, "/llms.txt");

  return (
    <div className="space-y-4">
      <SectionHead
        title="SEO & AI discovery"
        sub="Control how Uniklife, businesses, products and posts appear in Google, Bing and AI assistants"
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
              <RefreshCw className="size-3.5" /> Reload
            </button>
            <button
              type="button"
              className={btn("primary", "sm")}
              onClick={() => void save()}
              disabled={saving || !dirty}
            >
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
              {dirty ? "Save & publish" : "Saved"}
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Indexing"
          value={form.allowIndexing ? "On" : "Off"}
          icon={Search}
          tone={form.allowIndexing ? "success" : "danger"}
        />
        <Kpi
          label="AI crawlers"
          value={form.allowAiCrawlers ? "Allowed" : "Blocked"}
          icon={Bot}
          tone={form.allowAiCrawlers ? "ai" : "muted"}
        />
        <Kpi label="Site" value={form.siteName || "—"} icon={Globe} tone="brand" />
        <Kpi
          label="Status"
          value={dirty ? "Unsaved" : "Live"}
          icon={CheckCircle2}
          tone={dirty ? "warning" : "success"}
        />
      </div>

      {/* Quick links */}
      <Panel title="Public discovery endpoints" sub="Share these with Search Console / AI teams">
        <div className="space-y-2">
          {[
            { label: "Sitemap", url: sitemapUrl },
            { label: "Robots", url: robotsUrl },
            { label: "llms.txt (AI)", url: llmsUrl },
            { label: "Directory", url: absoluteFromSeo(form, "/directory") },
          ].map((row) => (
            <div
              key={row.label}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-card-2/40 px-3 py-2"
            >
              <span className="w-24 shrink-0 text-[11px] font-bold text-ink-3 uppercase">{row.label}</span>
              <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-2">{row.url}</code>
              <button type="button" className={btn("soft", "sm")} onClick={() => copy(row.url, row.label)} aria-label={`Copy the ${row.label} address`} title="Copy address">
                <Copy className="size-3.5" />
              </button>
              <a href={row.url} target="_blank" rel="noreferrer" className={btn("soft", "sm")} aria-label={`Open the ${row.label} in a new tab`} title="Open in a new tab">
                <ExternalLink className="size-3.5" />
              </a>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Site identity" sub="Defaults for every public page">
          <div className="space-y-3">
            <Field label="Canonical site URL" hint="https://your-domain.com">
              <input
                className="input font-mono text-[13px]"
                value={form.siteUrl}
                onChange={(e) => patch("siteUrl", e.target.value)}
                placeholder="https://app.uniklife.com"
              />
            </Field>
            <Field label="Site name">
              <input className="input" value={form.siteName} onChange={(e) => patch("siteName", e.target.value)} />
            </Field>
            <Field label="Default title">
              <input
                className="input"
                value={form.titleDefault}
                onChange={(e) => patch("titleDefault", e.target.value)}
              />
            </Field>
            <Field label="Title template" hint="Use %s for page title">
              <input
                className="input font-mono text-[13px]"
                value={form.titleTemplate}
                onChange={(e) => patch("titleTemplate", e.target.value)}
              />
            </Field>
            <Field label="Meta description">
              <textarea
                className="input min-h-24 resize-y text-[13px]"
                value={form.description}
                onChange={(e) => patch("description", e.target.value)}
                maxLength={320}
              />
            </Field>
            <Field label="Keywords" hint="Comma-separated">
              <textarea
                className="input min-h-16 resize-y text-[13px]"
                value={form.keywords}
                onChange={(e) => patch("keywords", e.target.value)}
              />
            </Field>
            <Field label="Locale" hint="e.g. en_IN">
              <input className="input" value={form.locale} onChange={(e) => patch("locale", e.target.value)} />
            </Field>
          </div>
        </Panel>

        <Panel title="Social & Open Graph" sub="Previews on WhatsApp, LinkedIn, X, Facebook">
          <div className="space-y-3">
            <Field label="Default OG image" hint="Absolute URL or /path.png (1200×630)">
              <input
                className="input font-mono text-[13px]"
                value={form.ogImage}
                onChange={(e) => patch("ogImage", e.target.value)}
              />
            </Field>
            <Field label="Twitter / X handle">
              <input
                className="input"
                value={form.twitterHandle}
                onChange={(e) => patch("twitterHandle", e.target.value)}
                placeholder="@uniklife"
              />
            </Field>
            <Field label="Facebook App ID" hint="Optional">
              <input
                className="input"
                value={form.facebookAppId}
                onChange={(e) => patch("facebookAppId", e.target.value)}
              />
            </Field>
            <div className="rounded-xl border border-line bg-card p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink-3 uppercase">
                <Share2 className="size-3.5" /> Preview card
              </p>
              <p className="mt-2 text-[13px] font-bold leading-snug">{form.titleDefault}</p>
              <p className="mt-1 line-clamp-2 text-[11px] text-ink-3">{form.description}</p>
              <p className="mt-2 font-mono text-[10px] text-ink-3">{form.siteUrl}</p>
            </div>
          </div>
        </Panel>

        <Panel title="Search engine verification" sub="Paste tokens from Google / Bing / Yandex">
          <div className="space-y-3">
            <Field label="Google Search Console">
              <input
                className="input font-mono text-[12px]"
                value={form.googleSiteVerification}
                onChange={(e) => patch("googleSiteVerification", e.target.value)}
                placeholder="google-site-verification content value"
              />
            </Field>
            <Field label="Bing Webmaster">
              <input
                className="input font-mono text-[12px]"
                value={form.bingSiteVerification}
                onChange={(e) => patch("bingSiteVerification", e.target.value)}
              />
            </Field>
            <Field label="Yandex">
              <input
                className="input font-mono text-[12px]"
                value={form.yandexVerification}
                onChange={(e) => patch("yandexVerification", e.target.value)}
              />
            </Field>
          </div>
        </Panel>

        <Panel title="Indexing & AI crawlers" sub="robots.txt policy">
          <div className="space-y-3">
            <Toggle
              label="Allow search indexing"
              desc="When off, robots.txt disallows all crawlers (emergency)"
              on={form.allowIndexing}
              onToggle={() => patch("allowIndexing", !form.allowIndexing)}
            />
            <Toggle
              label="Allow AI crawlers"
              desc="GPTBot, ClaudeBot, Google-Extended, Perplexity, Bytespider, etc."
              on={form.allowAiCrawlers}
              onToggle={() => patch("allowAiCrawlers", !form.allowAiCrawlers)}
            />
            <Field label="Extra disallow paths" hint="One path per line">
              <textarea
                className="input min-h-28 resize-y font-mono text-[12px]"
                value={form.robotsDisallow}
                onChange={(e) => patch("robotsDisallow", e.target.value)}
              />
            </Field>
          </div>
        </Panel>

        <Panel title="Sitemap contents" sub="What appears in /sitemap.xml">
          <div className="space-y-2">
            {(
              [
                ["sitemapBusinesses", "Business profiles"],
                ["sitemapPosts", "Posts"],
                ["sitemapCommunities", "Communities"],
                ["sitemapEvents", "Events"],
                ["sitemapCourses", "Courses"],
              ] as const
            ).map(([key, label]) => (
              <Toggle
                key={key}
                label={label}
                desc={`Include public ${label.toLowerCase()} in the sitemap`}
                on={form[key]}
                onToggle={() => patch(key, !form[key])}
              />
            ))}
          </div>
        </Panel>

        <Panel title="Organization schema" sub="JSON-LD Knowledge Graph signals">
          <div className="space-y-3">
            <Field label="Organization name">
              <input className="input" value={form.orgName} onChange={(e) => patch("orgName", e.target.value)} />
            </Field>
            <Field label="Legal name">
              <input
                className="input"
                value={form.orgLegalName}
                onChange={(e) => patch("orgLegalName", e.target.value)}
              />
            </Field>
            <Field label="Logo URL">
              <input
                className="input font-mono text-[12px]"
                value={form.orgLogo}
                onChange={(e) => patch("orgLogo", e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Public email">
                <input className="input" value={form.orgEmail} onChange={(e) => patch("orgEmail", e.target.value)} />
              </Field>
              <Field label="Public phone">
                <input className="input" value={form.orgPhone} onChange={(e) => patch("orgPhone", e.target.value)} />
              </Field>
            </div>
            <Field label="Address" hint="One line per address line — street, area, city, PIN">
              <textarea
                className="input min-h-20 resize-y"
                value={form.orgAddress}
                onChange={(e) => patch("orgAddress", e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Google Maps link" hint="The share URL of the real listing, not a search">
                <input
                  className="input font-mono text-[12px]"
                  value={form.orgMapUrl}
                  onChange={(e) => patch("orgMapUrl", e.target.value)}
                />
              </Field>
              <Field label="Coordinates" hint="lat,lng — the embedded map uses these in preference to the address">
                <input
                  className="input font-mono text-[12px]"
                  placeholder="17.4126,78.4489"
                  value={form.orgGeo}
                  onChange={(e) => patch("orgGeo", e.target.value)}
                />
              </Field>
            </div>
            <Field
              label="sameAs social profiles"
              hint="One URL per line. The organisation's own accounts only — the founder's go below."
            >
              <textarea
                className="input min-h-20 resize-y font-mono text-[12px]"
                value={form.orgSameAs}
                onChange={(e) => patch("orgSameAs", e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Founder name" hint="Leave blank to drop the founder from the schema entirely">
                <input
                  className="input"
                  value={form.orgFounderName}
                  onChange={(e) => patch("orgFounderName", e.target.value)}
                />
              </Field>
              <Field label="Founder job title">
                <input
                  className="input"
                  value={form.orgFounderJobTitle}
                  onChange={(e) => patch("orgFounderJobTitle", e.target.value)}
                />
              </Field>
            </div>
            <Field
              label="Founder sameAs profiles"
              hint="One URL per line. His personal accounts — kept apart so Google does not read the person and the company as one entity."
            >
              <textarea
                className="input min-h-20 resize-y font-mono text-[12px]"
                value={form.orgFounderSameAs}
                onChange={(e) => patch("orgFounderSameAs", e.target.value)}
              />
            </Field>
          </div>
        </Panel>
      </div>

      <Panel
        title="llms.txt — AI assistants"
        sub="ChatGPT, Claude, Gemini, Perplexity and others read this file for site context"
      >
        <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
          <Sparkles className="size-3.5 text-ai" />
          Served at <code className="font-mono text-ink-2">{llmsUrl}</code>
        </div>
        <textarea
          aria-label="llms.txt content"
          className="input min-h-[220px] resize-y font-mono text-[12px] leading-relaxed"
          value={form.llmsTxt}
          onChange={(e) => patch("llmsTxt", e.target.value)}
        />
      </Panel>

      <Panel title="Analytics (optional)" sub="Does not block indexing; helps measure organic traffic">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Google Analytics 4">
            {/* Moved (0257): one home for GA4, Meta and PostHog. The old
                seo.ga4Id value is still honoured as a fallback until the
                Analytics tab is given its own id. */}
            <a
              href="/admin/platform?section=analytics"
              className="input flex items-center text-[13px] text-brand hover:underline"
            >
              Moved to Platform &amp; Settings → Analytics
            </a>
          </Field>
          <Field label="Google Tag Manager">
            <input
              className="input font-mono text-[13px]"
              value={form.gtmId}
              onChange={(e) => patch("gtmId", e.target.value)}
              placeholder="GTM-XXXXXXX"
            />
          </Field>
        </div>
      </Panel>

      <div className="card border-brand/20 bg-brand/5 p-4 text-[12px] leading-relaxed text-ink-2">
        <p className="flex items-center gap-2 font-bold text-ink">
          <Building2 className="size-4 text-brand" /> What gets indexed
        </p>
        <ul className="mt-2 list-inside list-disc space-y-1 text-ink-3">
          <li>
            <strong className="text-ink-2">Businesses, products, posts, communities, events, courses</strong> are
            public paths (no login wall for crawlers) with Open Graph + JSON-LD.
          </li>
          <li>
            Submit <code className="font-mono">{sitemapUrl}</code> in Google Search Console and Bing Webmaster.
          </li>
          <li>
            AI systems discover structure via <code className="font-mono">llms.txt</code>, sitemap, and schema.org
            LocalBusiness / SocialMediaPosting markup.
          </li>
          <li>Set NEXT_PUBLIC_APP_URL to your production domain so absolute URLs stay correct.</li>
        </ul>
      </div>

      <div className="flex justify-end">
        <button type="button" className={btn("primary", "md")} disabled={saving || !dirty} onClick={() => void save()}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Save SEO settings
        </button>
      </div>
    </div>
  );
}

function Toggle({
  label,
  desc,
  on,
  onToggle,
}: {
  label: string;
  desc: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold">{label}</p>
        <p className="text-[11px] text-ink-3">{desc}</p>
      </div>
      <Switch label={label} on={on} onToggle={onToggle} />
    </div>
  );
}
