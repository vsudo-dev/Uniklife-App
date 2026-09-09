"use client";

import { useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Cast,
  Check,
  Clock,
  Download,
  Droplet,
  Fingerprint,
  Globe,
  KeyRound,
  Link2,
  Lock,
  MonitorSmartphone,
  PictureInPicture,
  Play,
  ShieldCheck,
  Video,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Kpi, MiniBars, Panel, Pill, type Tone } from "./widgets";
import { VideoPlayer } from "./video-player";
import { ENTERPRISE_CHECKLIST, SECURITY_LEVELS, VIDEO_SOURCES, type LmsVideo, type SecurityLevel } from "./data";

export function VideoConfig({ video, onBack }: { video: LmsVideo; onBack: () => void }) {
  const [level, setLevel] = useState<SecurityLevel>(video.level);
  const [source, setSource] = useState(video.source);
  const [allowDownload, setAllowDownload] = useState(false);
  const [pip, setPip] = useState(true);
  const [casting, setCasting] = useState(false);
  const [offline, setOffline] = useState(true);
  const [prot, setProt] = useState<Record<string, boolean>>({
    rightclick: true, hotlink: true, domain: true, tokens: true, encrypted: true,
    wmVisible: true, wmInvisible: true, wmEmail: true, wmTimestamp: true, concurrent: true,
  });
  const secured = level >= 2;
  const enterprise = level >= 4;

  const toggle = (k: string) => setProt((p) => ({ ...p, [k]: !p[k] }));

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 transition hover:text-ink">
        <ArrowLeft className="size-4" /> Video sources
      </button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold"><Video className="size-4 text-learn" /> {video.lesson}</h2>
          <p className="text-[12px] text-ink-3">{video.course} · {video.duration} · {source}</p>
        </div>
        <button onClick={() => toast("Video source & security policy saved", "success")} className={btn("primary", "sm")}>Save policy</button>
      </div>

      {/* Netflix/JW-style player */}
      <VideoPlayer
        title={video.lesson}
        duration={video.duration}
        levelName={`L${level} · ${SECURITY_LEVELS[level - 1].name}`}
        secured={secured}
        enterprise={enterprise}
        watermark={prot.wmVisible && level >= 3}
      />
      <p className="text-center font-mono text-[10px] text-ink-3">🔒 original URL never exposed → tokenized, encrypted .m3u8 · every request authenticated, watermarked & logged</p>

      <Tabs
        urlKey="tab"
        items={[
          {
            id: "source", label: "Source", content: (
              <div className="grid gap-3 lg:grid-cols-2">
                <Panel title="Video source">
                  <Field label="Video type" icon={Video}>
                    <select value={source} onChange={(e) => setSource(e.target.value)} className="input h-10 w-full">
                      {VIDEO_SOURCES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </Field>
                  <Field label="Playback URL (tokenized)" icon={Link2}>
                    <input readOnly value={`https://cdn.unikbiz.stream/${video.id}/•••••.m3u8?token=•••`} className="input h-10 w-full font-mono text-[11px] text-ink-3" />
                  </Field>
                  <Field label="Backup URL" icon={Link2}><input placeholder="https://backup-cdn/…" className="input h-10 w-full" /></Field>
                  <Field label="Expiry" icon={Clock}><input defaultValue="Token: 5 min · asset: none" className="input h-10 w-full" /></Field>
                </Panel>
                <Panel title="Assets">
                  <div className="flex items-center justify-between py-1.5 text-[13px]"><span className="text-ink-3">Thumbnail</span><Pill tone="success">Uploaded</Pill></div>
                  <div className="flex items-center justify-between py-1.5 text-[13px]"><span className="text-ink-3">Captions (VTT)</span><Pill tone="success">EN · TE</Pill></div>
                  <div className="flex items-center justify-between py-1.5 text-[13px]"><span className="text-ink-3">Transcript</span><Pill tone="muted">Auto (AI)</Pill></div>
                  <div className="flex items-center justify-between py-1.5 text-[13px]"><span className="text-ink-3">Preview duration</span><span className="font-semibold">30s free</span></div>
                  <div className="flex items-center justify-between py-1.5 text-[13px]"><span className="text-ink-3">Status</span><Pill tone={video.status === "Live" ? "success" : video.status === "Processing" ? "warning" : "muted"}>{video.status}</Pill></div>
                </Panel>
              </div>
            ),
          },
          {
            id: "security", label: "Security", content: (
              <div className="space-y-4">
                {/* level selector */}
                <div>
                  <p className="mb-2 text-sm font-bold">Security level</p>
                  <div className="grid gap-2 sm:grid-cols-4">
                    {SECURITY_LEVELS.map((l) => {
                      const active = l.level === level;
                      return (
                        <button key={l.level} onClick={() => setLevel(l.level)} className={cn("rounded-xl border p-3 text-left transition", active ? "border-brand bg-brand/5" : "border-line hover:bg-card-2")}>
                          <span className="flex items-center justify-between">
                            <span className="text-[13px] font-bold">L{l.level} · {l.name}</span>
                            {active && <Check className="size-4 text-brand" />}
                          </span>
                          <span className="mt-1 block text-[10px] text-ink-3">{l.features.length} protections</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {SECURITY_LEVELS[level - 1].features.map((f) => (
                      <Pill key={f} tone={SECURITY_LEVELS[level - 1].tone as Tone}><Check className="size-3" /> {f}</Pill>
                    ))}
                  </div>
                </div>

                <Panel title="Protections" sub="Fine-tune what's enforced on every playback">
                  <div className="grid gap-x-6 sm:grid-cols-2">
                    {[
                      { k: "rightclick", label: "Disable right-click & context menu", icon: Lock },
                      { k: "hotlink", label: "Prevent hotlinking", icon: Link2 },
                      { k: "domain", label: "Domain lock / origin validation", icon: Globe },
                      { k: "tokens", label: "Short-lived session tokens", icon: KeyRound },
                      { k: "encrypted", label: "Encrypted HLS (AES-128)", icon: ShieldCheck },
                      { k: "wmVisible", label: "Visible watermark", icon: Droplet },
                      { k: "wmInvisible", label: "Invisible watermark", icon: Droplet },
                      { k: "wmEmail", label: "Email in watermark", icon: Droplet },
                      { k: "wmTimestamp", label: "Timestamp watermark", icon: Clock },
                      { k: "concurrent", label: "Concurrent device limit", icon: MonitorSmartphone },
                    ].map((p) => {
                      const Icon = p.icon;
                      return (
                        <div key={p.k} className="flex items-center gap-3 py-2">
                          <Icon className="size-4 shrink-0 text-ink-3" />
                          <span className="flex-1 text-[13px] font-medium">{p.label}</span>
                          <Switch on={!!prot[p.k]} onToggle={() => toggle(p.k)} label={p.label} />
                        </div>
                      );
                    })}
                  </div>
                </Panel>

                <Panel title="Enterprise security checklist">
                  <div className="flex flex-wrap gap-1.5">
                    {ENTERPRISE_CHECKLIST.map((c) => (
                      <Pill key={c} tone={enterprise ? "success" : "muted"}>{enterprise ? <Check className="size-3" /> : null} {c}</Pill>
                    ))}
                  </div>
                  {!enterprise && <p className="mt-2 text-[11px] text-ink-3">Set level to <b>L4 · Enterprise</b> to enforce the full checklist.</p>}
                </Panel>
              </div>
            ),
          },
          {
            id: "playback", label: "Playback", content: (
              <div className="space-y-3">
                <Panel title="Playback controls">
                  <Row2 icon={Download} label="Allow download" on={allowDownload} set={() => setAllowDownload((v) => !v)} />
                  <Row2 icon={PictureInPicture} label="Picture-in-picture" on={pip} set={() => setPip((v) => !v)} />
                  <Row2 icon={Cast} label="Allow casting" on={casting} set={() => setCasting((v) => !v)} />
                  <Row2 icon={MonitorSmartphone} label="Offline download (mobile only)" on={offline} set={() => setOffline((v) => !v)} />
                </Panel>
                <Panel title="Speeds & completion">
                  <p className="mb-1.5 text-[11px] text-ink-3">Allowed playback speeds</p>
                  <div className="flex flex-wrap gap-1.5">
                    {["0.5x", "1x", "1.25x", "1.5x", "2x"].map((s) => <Pill key={s} tone="brand">{s}</Pill>)}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {[{ k: "Preview", v: "30s" }, { k: "Min watch % to complete", v: "90%" }, { k: "Auto-complete at", v: "95%" }].map((x) => (
                      <div key={x.k}><p className="text-[11px] text-ink-3">{x.k}</p><p className="text-[13px] font-bold">{x.v}</p></div>
                    ))}
                  </div>
                </Panel>
              </div>
            ),
          },
          {
            id: "analytics", label: "Analytics", content: (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Kpi label="Views" value="8,420" icon={Play} tone="brand" />
                  <Kpi label="Unique viewers" value="3,110" icon={MonitorSmartphone} tone="info" />
                  <Kpi label="Avg watch time" value="9m 12s" icon={Clock} tone="success" />
                  <Kpi label="Completion" value="74%" icon={BarChart3} tone="warning" />
                </div>
                <Panel title="Drop-off curve" sub="% of viewers still watching">
                  <MiniBars data={[100, 96, 92, 88, 84, 79, 74, 71, 66, 60, 52, 41]} tone="brand" className="h-36" />
                </Panel>
                <Panel title="Playback logging"><p className="text-[12px] text-ink-2"><Fingerprint className="mr-1 inline size-3.5 text-ai" /> Every request logged with token, session, device, IP and watermark ID — traceable to a single viewer.</p></Panel>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}

function Field({ label, icon: Icon, children }: { label: string; icon: typeof Video; children: React.ReactNode }) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-ink-3"><Icon className="size-3.5" /> {label}</span>
      {children}
    </label>
  );
}

function Row2({ icon: Icon, label, on, set }: { icon: typeof Video; label: string; on: boolean; set: () => void }) {
  return (
    <div className="flex items-center gap-3 py-2">
      <Icon className="size-4 shrink-0 text-ink-3" />
      <span className="flex-1 text-[13px] font-medium">{label}</span>
      <Switch on={on} onToggle={set} label={label} />
    </div>
  );
}
