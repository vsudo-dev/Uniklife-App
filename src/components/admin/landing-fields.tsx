"use client";

/**
 * The form half of the landing builder: one editor per block type, built from a
 * small set of shared controls.
 *
 * Deliberately plain inputs rather than a rich-text surface. The landing page's
 * typography is the design system's job, and a WYSIWYG box invites pasted
 * markup — bold tags, inline colours, a font lifted out of Word — straight into
 * the highest-traffic page on the domain. The only formatting an editor can
 * express here is `*emphasis*`, which renders as a real `<em>` and cannot carry
 * anything else. See `emphasisParts` in src/lib/landing.ts.
 *
 * Every list control offers add, remove and move because reordering bullets is
 * the second thing anyone wants after rewriting one, and a list you can only
 * append to gets abandoned.
 */

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { btn } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  ACCENTS,
  FEATURE_PRESETS,
  FEATURE_PRESET_LABEL,
  ICONS,
  type Accent,
  type ClosingContent,
  type CtaLink,
  type DealFlowContent,
  type EditorialContent,
  type FeatureContent,
  type FooterNavContent,
  type HeroContent,
  type IconName,
  type LandingBlock,
  type MobileContent,
  type NetworkFlowContent,
  type OwnerNeedsContent,
  type PricingTeaserContent,
  type StatsContent,
  type SupportTrioContent,
  type TrustLadderContent,
  type WhyContent,
} from "@/lib/landing";
import { ACCENT_LABEL, ICON_LABEL } from "@/components/marketing/landing-atoms";

/* ------------------------------- primitives ------------------------------- */

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-bold tracking-wide text-ink-2 uppercase">
        {label}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-ink-3">{hint}</span> : null}
    </label>
  );
}

const inputCls =
  "w-full rounded-[10px] border border-line bg-card px-3 py-2 text-[13px] text-ink outline-none transition focus:border-brand/40 focus:ring-2 focus:ring-brand/15";

function TextIn({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <input
      type="text"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={inputCls}
    />
  );
}

function AreaIn({
  value,
  onChange,
  rows = 3,
}: {
  value: string;
  onChange: (v: string) => void;
  rows?: number;
}) {
  return (
    <textarea
      value={value}
      rows={rows}
      onChange={(e) => onChange(e.target.value)}
      className={cn(inputCls, "resize-y leading-relaxed")}
    />
  );
}

function LinkIn({
  label,
  value,
  onChange,
}: {
  label: string;
  value: CtaLink;
  onChange: (v: CtaLink) => void;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Field label={`${label} — text`}>
        <TextIn value={value.label} onChange={(label2) => onChange({ ...value, label: label2 })} />
      </Field>
      <Field label={`${label} — link`} hint="A path like /signup, or #marketplace to scroll">
        <TextIn value={value.href} onChange={(href) => onChange({ ...value, href })} />
      </Field>
    </div>
  );
}

function Pick<T extends string>({
  value,
  options,
  labels,
  onChange,
}: {
  value: T;
  options: readonly T[];
  labels: Record<T, string>;
  onChange: (v: T) => void;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as T)} className={inputCls}>
      {options.map((o) => (
        <option key={o} value={o}>
          {labels[o]}
        </option>
      ))}
    </select>
  );
}

/** Move item `i` by `dir`, or return the list untouched at either end. */
function moved<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** The three controls every repeatable row carries. */
function RowTools({
  onUp,
  onDown,
  onRemove,
  canRemove = true,
}: {
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
  canRemove?: boolean;
}) {
  return (
    <div className="flex shrink-0 gap-1">
      <button type="button" className={btn("ghost", "sm")} onClick={onUp} aria-label="Move up">
        <ArrowUp className="size-3.5" />
      </button>
      <button type="button" className={btn("ghost", "sm")} onClick={onDown} aria-label="Move down">
        <ArrowDown className="size-3.5" />
      </button>
      <button
        type="button"
        className={btn("ghost", "sm", "text-danger hover:bg-danger/10")}
        onClick={onRemove}
        disabled={!canRemove}
        aria-label="Remove"
      >
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}

/** A list of plain strings — bullets, points, signals. */
function StringList({
  label,
  hint,
  items,
  onChange,
  placeholder,
}: {
  label: string;
  hint?: string;
  items: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
}) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-bold tracking-wide text-ink-2 uppercase">{label}</p>
      {hint ? <p className="mb-2 text-[11px] text-ink-3">{hint}</p> : null}
      <div className="space-y-2">
        {items.map((item, i) => (
          <div key={i} className="flex items-start gap-2">
            <input
              type="text"
              value={item}
              placeholder={placeholder}
              onChange={(e) => {
                const next = [...items];
                next[i] = e.target.value;
                onChange(next);
              }}
              className={inputCls}
            />
            <RowTools
              onUp={() => onChange(moved(items, i, -1))}
              onDown={() => onChange(moved(items, i, 1))}
              onRemove={() => onChange(items.filter((_, k) => k !== i))}
            />
          </div>
        ))}
      </div>
      <button
        type="button"
        className={btn("soft", "sm", "mt-2")}
        onClick={() => onChange([...items, ""])}
      >
        <Plus className="size-3.5" /> Add
      </button>
    </div>
  );
}

/**
 * A list of objects — cards, steps, metrics, spec-sheet entries.
 *
 * `blank()` supplies a new row rather than the caller spreading an empty object,
 * so a freshly added card starts with valid values for its icon and accent
 * instead of an empty string the renderer would have to fall back on.
 */
function RepeatList<T>({
  label,
  hint,
  items,
  onChange,
  blank,
  render,
  addLabel = "Add",
}: {
  label: string;
  hint?: string;
  items: T[];
  onChange: (v: T[]) => void;
  blank: () => T;
  render: (item: T, set: (patch: Partial<T>) => void, index: number) => React.ReactNode;
  addLabel?: string;
}) {
  const setAt = (i: number) => (patch: Partial<T>) => {
    const next = [...items];
    next[i] = { ...next[i], ...patch };
    onChange(next);
  };

  return (
    <div>
      <p className="mb-1 text-[11px] font-bold tracking-wide text-ink-2 uppercase">{label}</p>
      {hint ? <p className="mb-2 text-[11px] text-ink-3">{hint}</p> : null}
      <div className="space-y-3">
        {items.map((item, i) => (
          <div key={i} className="rounded-[12px] border border-line bg-card-2/40 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-ink-3">
                {String(i + 1).padStart(2, "0")}
              </span>
              <RowTools
                onUp={() => onChange(moved(items, i, -1))}
                onDown={() => onChange(moved(items, i, 1))}
                onRemove={() => onChange(items.filter((_, k) => k !== i))}
              />
            </div>
            <div className="space-y-2">{render(item, setAt(i), i)}</div>
          </div>
        ))}
      </div>
      <button
        type="button"
        className={btn("soft", "sm", "mt-2")}
        onClick={() => onChange([...items, blank()])}
      >
        <Plus className="size-3.5" /> {addLabel}
      </button>
    </div>
  );
}

const EM_HINT = "Wrap a phrase in *asterisks* to set it in the display italic";

/* ------------------------------ block editors ----------------------------- */

type Setter<T> = (patch: Partial<T>) => void;

function HeroEditor({ c, set }: { c: HeroContent; set: Setter<HeroContent> }) {
  return (
    <>
      <Field label="Kicker">
        <TextIn value={c.kicker} onChange={(kicker) => set({ kicker })} />
      </Field>
      <Field label="Headline" hint={`One line per line. ${EM_HINT}`}>
        <AreaIn value={c.title} onChange={(title) => set({ title })} rows={3} />
      </Field>
      <Field label="Body">
        <AreaIn value={c.body} onChange={(body) => set({ body })} />
      </Field>
      <LinkIn label="Primary button" value={c.primary} onChange={(primary) => set({ primary })} />
      <LinkIn
        label="Secondary button"
        value={c.secondary}
        onChange={(secondary) => set({ secondary })}
      />
      <StringList
        label="Highlights"
        hint="Three short proof points under the buttons. The symbols belong to the slots and are not editable."
        items={c.signals}
        onChange={(signals) => set({ signals })}
      />
      <Field label="Scroll cue">
        <TextIn value={c.scrollCue} onChange={(scrollCue) => set({ scrollCue })} />
      </Field>
      <RepeatList
        label="Bottom rail"
        items={c.rail}
        onChange={(rail) => set({ rail })}
        blank={() => ({ title: "", body: "" })}
        render={(r, setR) => (
          <>
            <Field label="Title">
              <TextIn value={r.title} onChange={(title) => setR({ title })} />
            </Field>
            <Field label="Line under it">
              <TextIn value={r.body} onChange={(body) => setR({ body })} />
            </Field>
          </>
        )}
      />
      <RepeatList
        label="Top navigation"
        hint="Links starting with # scroll to a section on this page; anything else navigates."
        items={c.navLinks}
        onChange={(navLinks) => set({ navLinks })}
        blank={() => ({ label: "", href: "/" })}
        render={(l, setL) => (
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Text">
              <TextIn value={l.label} onChange={(label) => setL({ label })} />
            </Field>
            <Field label="Link">
              <TextIn value={l.href} onChange={(href) => setL({ href })} />
            </Field>
          </div>
        )}
      />
      <LinkIn label="Sign in" value={c.signIn} onChange={(signIn) => set({ signIn })} />
      <LinkIn label="Join" value={c.join} onChange={(join) => set({ join })} />
      <Field
        label="Photograph description"
        hint="Read aloud by screen readers and by crawlers. Describe what is in the picture."
      >
        <TextIn value={c.photoAlt} onChange={(photoAlt) => set({ photoAlt })} />
      </Field>
      <Field label="Photograph caption" hint="Shown on phones, under the picture">
        <TextIn value={c.photoCaption} onChange={(photoCaption) => set({ photoCaption })} />
      </Field>
    </>
  );
}

function WhyEditor({ c, set }: { c: WhyContent; set: Setter<WhyContent> }) {
  return (
    <>
      <Field label="Eyebrow">
        <TextIn value={c.eyebrow} onChange={(eyebrow) => set({ eyebrow })} />
      </Field>
      <Field label="Heading">
        <TextIn value={c.title} onChange={(title) => set({ title })} />
      </Field>
      <Field label="Sub-heading">
        <TextIn value={c.subhead} onChange={(subhead) => set({ subhead })} />
      </Field>
      <RepeatList
        label="Reason cards"
        items={c.cards}
        onChange={(cards) => set({ cards })}
        addLabel="Add card"
        blank={() => ({
          number: String(c.cards.length + 1).padStart(2, "0"),
          emoji: "✨",
          icon: "sparkles" as IconName,
          accent: "blue" as Accent,
          heading: "",
          body: "",
        })}
        render={(card, setC) => (
          <>
            <div className="grid gap-2 sm:grid-cols-4">
              <Field label="Number">
                <TextIn value={card.number} onChange={(number) => setC({ number })} />
              </Field>
              <Field label="Emoji">
                <TextIn value={card.emoji} onChange={(emoji) => setC({ emoji })} />
              </Field>
              <Field label="Icon">
                <Pick
                  value={card.icon}
                  options={ICONS}
                  labels={ICON_LABEL}
                  onChange={(icon) => setC({ icon })}
                />
              </Field>
              <Field label="Accent">
                <Pick
                  value={card.accent}
                  options={ACCENTS}
                  labels={ACCENT_LABEL}
                  onChange={(accent) => setC({ accent })}
                />
              </Field>
            </div>
            <Field label="Heading">
              <TextIn value={card.heading} onChange={(heading) => setC({ heading })} />
            </Field>
            <Field label="Body">
              <AreaIn value={card.body} onChange={(body) => setC({ body })} />
            </Field>
          </>
        )}
      />
      <Field label="Closing line">
        <TextIn value={c.closing} onChange={(closing) => set({ closing })} />
      </Field>
      <LinkIn label="Closing link" value={c.link} onChange={(link) => set({ link })} />
    </>
  );
}

function NetworkFlowEditor({
  c,
  set,
}: {
  c: NetworkFlowContent;
  set: Setter<NetworkFlowContent>;
}) {
  return (
    <>
      <Field label="Kicker">
        <TextIn value={c.kicker} onChange={(kicker) => set({ kicker })} />
      </Field>
      <Field label="Heading" hint={EM_HINT}>
        <AreaIn value={c.title} onChange={(title) => set({ title })} rows={2} />
      </Field>
      <Field label="Body">
        <AreaIn value={c.body} onChange={(body) => set({ body })} />
      </Field>
      <RepeatList
        label="Steps"
        items={c.steps}
        onChange={(steps) => set({ steps })}
        addLabel="Add step"
        blank={() => ({ number: String(c.steps.length + 1).padStart(2, "0"), title: "", body: "" })}
        render={(s, setS) => (
          <>
            <div className="grid gap-2 sm:grid-cols-[7rem_1fr]">
              <Field label="Number">
                <TextIn value={s.number} onChange={(number) => setS({ number })} />
              </Field>
              <Field label="Title">
                <TextIn value={s.title} onChange={(title) => setS({ title })} />
              </Field>
            </div>
            <Field label="Body">
              <TextIn value={s.body} onChange={(body) => setS({ body })} />
            </Field>
          </>
        )}
      />
      <LinkIn label="Link" value={c.link} onChange={(link) => set({ link })} />
    </>
  );
}

function StatsEditor({ c, set }: { c: StatsContent; set: Setter<StatsContent> }) {
  return (
    <RepeatList
      label="Stats"
      hint="Four read best — the strip is a four-column grid on wide screens."
      items={c.items}
      onChange={(items) => set({ items })}
      addLabel="Add stat"
      blank={() => ({ value: "", label: "" })}
      render={(s, setS) => (
        <div className="grid gap-2 sm:grid-cols-[9rem_1fr]">
          <Field label="Value">
            <TextIn value={s.value} onChange={(value) => setS({ value })} />
          </Field>
          <Field label="Label">
            <TextIn value={s.label} onChange={(label) => setS({ label })} />
          </Field>
        </div>
      )}
    />
  );
}

function EditorialEditor({ c, set }: { c: EditorialContent; set: Setter<EditorialContent> }) {
  return (
    <>
      <Field label="Kicker">
        <TextIn value={c.kicker} onChange={(kicker) => set({ kicker })} />
      </Field>
      <Field label="Heading" hint={EM_HINT}>
        <TextIn value={c.title} onChange={(title) => set({ title })} />
      </Field>
      <Field label="Body">
        <AreaIn value={c.body} onChange={(body) => set({ body })} />
      </Field>
      <Field label="Photograph tag" hint="The small pill over the picture">
        <TextIn value={c.tag} onChange={(tag) => set({ tag })} />
      </Field>
      <RepeatList
        label="Metrics"
        items={c.metrics}
        onChange={(metrics) => set({ metrics })}
        addLabel="Add metric"
        blank={() => ({ value: "", label: "" })}
        render={(m, setM) => (
          <div className="grid gap-2 sm:grid-cols-[9rem_1fr]">
            <Field label="Value">
              <TextIn value={m.value} onChange={(value) => setM({ value })} />
            </Field>
            <Field label="Label">
              <TextIn value={m.label} onChange={(label) => setM({ label })} />
            </Field>
          </div>
        )}
      />
      <Field label="Photograph description" hint="For screen readers and crawlers">
        <TextIn value={c.photoAlt} onChange={(photoAlt) => set({ photoAlt })} />
      </Field>
    </>
  );
}

function OwnerNeedsEditor({ c, set }: { c: OwnerNeedsContent; set: Setter<OwnerNeedsContent> }) {
  return (
    <>
      <Field label="Overline">
        <TextIn value={c.overline} onChange={(overline) => set({ overline })} />
      </Field>
      <Field label="Heading" hint={EM_HINT}>
        <TextIn value={c.title} onChange={(title) => set({ title })} />
      </Field>
      <Field label="Body">
        <AreaIn value={c.body} onChange={(body) => set({ body })} />
      </Field>
      <RepeatList
        label="Outcome cards"
        hint="Four fit the grid exactly."
        items={c.cards}
        onChange={(cards) => set({ cards })}
        addLabel="Add card"
        blank={() => ({
          number: String(c.cards.length + 1).padStart(2, "0"),
          icon: "sparkles" as IconName,
          accent: "blue" as Accent,
          label: "",
          title: "",
          body: "",
          signal: "",
        })}
        render={(card, setC) => (
          <>
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label="Number">
                <TextIn value={card.number} onChange={(number) => setC({ number })} />
              </Field>
              <Field label="Icon">
                <Pick
                  value={card.icon}
                  options={ICONS}
                  labels={ICON_LABEL}
                  onChange={(icon) => setC({ icon })}
                />
              </Field>
              <Field label="Accent">
                <Pick
                  value={card.accent}
                  options={ACCENTS}
                  labels={ACCENT_LABEL}
                  onChange={(accent) => setC({ accent })}
                />
              </Field>
            </div>
            <Field label="Label">
              <TextIn value={card.label} onChange={(label) => setC({ label })} />
            </Field>
            <Field label="Title">
              <TextIn value={card.title} onChange={(title) => setC({ title })} />
            </Field>
            <Field label="Body">
              <AreaIn value={card.body} onChange={(body) => setC({ body })} />
            </Field>
            <Field label="Footer signal">
              <TextIn value={card.signal} onChange={(signal) => setC({ signal })} />
            </Field>
          </>
        )}
      />
      <Field label="Closing line" hint="Wrap the opening clause in **double asterisks** to bold it">
        <AreaIn value={c.closing} onChange={(closing) => set({ closing })} rows={2} />
      </Field>
      <LinkIn label="Closing button" value={c.cta} onChange={(cta) => set({ cta })} />
    </>
  );
}

function FeatureEditor({ c, set }: { c: FeatureContent; set: Setter<FeatureContent> }) {
  return (
    <>
      <Field
        label="Product section"
        hint="Chooses the illustration, the icon and the colour together — they are one design decision."
      >
        <Pick
          value={c.preset}
          options={FEATURE_PRESETS}
          labels={FEATURE_PRESET_LABEL}
          onChange={(preset) => set({ preset })}
        />
      </Field>
      <Field label="Eyebrow">
        <TextIn value={c.eyebrow} onChange={(eyebrow) => set({ eyebrow })} />
      </Field>
      <Field label="Heading">
        <TextIn value={c.title} onChange={(title) => set({ title })} />
      </Field>
      <Field label="Body">
        <AreaIn value={c.body} onChange={(body) => set({ body })} />
      </Field>
      <StringList
        label="Bullets"
        hint="What the section sells. Four or five read best."
        items={c.bullets}
        onChange={(bullets) => set({ bullets })}
      />
      <LinkIn label="Button" value={c.cta} onChange={(cta) => set({ cta })} />
      <div className="flex items-center justify-between gap-3 rounded-[12px] border border-line bg-card-2/40 p-3">
        <div className="min-w-0">
          <p className="text-[13px] font-bold">Illustration on the left</p>
          <p className="mt-0.5 text-[11px] text-ink-3">
            The page alternates sides down the column. Flip this when you reorder sections so two
            neighbours do not land the same way round.
          </p>
        </div>
        <Switch
          on={c.mirrored}
          onToggle={() => set({ mirrored: !c.mirrored })}
          label="Illustration on the left"
        />
      </div>
      <RepeatList
        label="Spec sheet"
        hint="The proof under the section. Bullets sell; these have to be true of the product today."
        items={c.detail}
        onChange={(detail) => set({ detail })}
        addLabel="Add capability"
        blank={() => ({ h: "", p: "" })}
        render={(d, setD) => (
          <>
            <Field label="Term">
              <TextIn value={d.h} onChange={(h) => setD({ h })} />
            </Field>
            <Field label="Detail">
              <AreaIn value={d.p} onChange={(p) => setD({ p })} />
            </Field>
          </>
        )}
      />
    </>
  );
}

function SupportTrioEditor({ c, set }: { c: SupportTrioContent; set: Setter<SupportTrioContent> }) {
  return (
    <>
      <Field label="Overline">
        <TextIn value={c.overline} onChange={(overline) => set({ overline })} />
      </Field>
      <Field label="Heading" hint={EM_HINT}>
        <TextIn value={c.title} onChange={(title) => set({ title })} />
      </Field>
      <Field label="Body">
        <AreaIn value={c.body} onChange={(body) => set({ body })} />
      </Field>
      <RepeatList
        label="Cards"
        hint="Three fit the row."
        items={c.cards}
        onChange={(cards) => set({ cards })}
        addLabel="Add card"
        blank={() => ({
          icon: "sparkles" as IconName,
          accent: "blue" as Accent,
          title: "",
          body: "",
          points: [],
          href: "/",
        })}
        render={(card, setC) => (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Icon">
                <Pick
                  value={card.icon}
                  options={ICONS}
                  labels={ICON_LABEL}
                  onChange={(icon) => setC({ icon })}
                />
              </Field>
              <Field label="Accent">
                <Pick
                  value={card.accent}
                  options={ACCENTS}
                  labels={ACCENT_LABEL}
                  onChange={(accent) => setC({ accent })}
                />
              </Field>
            </div>
            <Field label="Title">
              <TextIn value={card.title} onChange={(title) => setC({ title })} />
            </Field>
            <Field label="Body">
              <AreaIn value={card.body} onChange={(body) => setC({ body })} />
            </Field>
            <StringList
              label="Points"
              items={card.points}
              onChange={(points) => setC({ points })}
            />
            <Field label="Links to">
              <TextIn value={card.href} onChange={(href) => setC({ href })} />
            </Field>
          </>
        )}
      />
    </>
  );
}

function MobileEditor({ c, set }: { c: MobileContent; set: Setter<MobileContent> }) {
  return (
    <>
      <Field label="Kicker">
        <TextIn value={c.kicker} onChange={(kicker) => set({ kicker })} />
      </Field>
      <Field label="Heading">
        <TextIn value={c.title} onChange={(title) => set({ title })} />
      </Field>
      <Field
        label="Body"
        hint="Android is live and iOS is not. Keep that true here — the store badges say so, but a reader who only takes in this paragraph should not come away expecting an iPhone app today."
      >
        <AreaIn value={c.body} onChange={(body) => set({ body })} rows={4} />
      </Field>
      <RepeatList
        label="Benefits"
        items={c.benefits}
        onChange={(benefits) => set({ benefits })}
        addLabel="Add benefit"
        blank={() => ({
          number: String(c.benefits.length + 1).padStart(2, "0"),
          title: "",
          body: "",
        })}
        render={(b, setB) => (
          <>
            <div className="grid gap-2 sm:grid-cols-[7rem_1fr]">
              <Field label="Number">
                <TextIn value={b.number} onChange={(number) => setB({ number })} />
              </Field>
              <Field label="Title">
                <TextIn value={b.title} onChange={(title) => setB({ title })} />
              </Field>
            </div>
            <Field label="Body">
              <TextIn value={b.body} onChange={(body) => setB({ body })} />
            </Field>
          </>
        )}
      />
      <Field label="Badges label">
        <TextIn value={c.badgesLabel} onChange={(badgesLabel) => set({ badgesLabel })} />
      </Field>
      <div className="rounded-[12px] border border-line bg-card-2/40 p-3">
        <p className="mb-2 text-[11px] font-bold tracking-wide text-ink-2 uppercase">
          Floating chips around the phone
        </p>
        <div className="space-y-2">
          <Field label="Community chip">
            <TextIn
              value={c.floatCommunity}
              onChange={(floatCommunity) => set({ floatCommunity })}
            />
          </Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Message chip — title">
              <TextIn
                value={c.floatMessageTitle}
                onChange={(floatMessageTitle) => set({ floatMessageTitle })}
              />
            </Field>
            <Field label="Message chip — line">
              <TextIn
                value={c.floatMessageBody}
                onChange={(floatMessageBody) => set({ floatMessageBody })}
              />
            </Field>
          </div>
          <Field label="AI chip">
            <TextIn value={c.floatAi} onChange={(floatAi) => set({ floatAi })} />
          </Field>
        </div>
      </div>
    </>
  );
}

function ClosingEditor({ c, set }: { c: ClosingContent; set: Setter<ClosingContent> }) {
  return (
    <>
      <Field label="Overline">
        <TextIn value={c.overline} onChange={(overline) => set({ overline })} />
      </Field>
      <Field label="Heading" hint={EM_HINT}>
        <TextIn value={c.title} onChange={(title) => set({ title })} />
      </Field>
      <Field label="Body">
        <AreaIn value={c.body} onChange={(body) => set({ body })} />
      </Field>
      <LinkIn label="Primary button" value={c.primary} onChange={(primary) => set({ primary })} />
      <LinkIn
        label="Secondary button"
        value={c.secondary}
        onChange={(secondary) => set({ secondary })}
      />
    </>
  );
}

function FooterNavEditor({ c, set }: { c: FooterNavContent; set: Setter<FooterNavContent> }) {
  return (
    <RepeatList
      label="Footer links"
      hint="Google draws sitelinks from what the homepage links to, and reads About and Contact to decide who the brand is — worth keeping them near the front."
      items={c.links}
      onChange={(links) => set({ links })}
      addLabel="Add link"
      blank={() => ({ label: "", href: "/" })}
      render={(l, setL) => (
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Text">
            <TextIn value={l.label} onChange={(label) => setL({ label })} />
          </Field>
          <Field label="Link">
            <TextIn value={l.href} onChange={(href) => setL({ href })} />
          </Field>
        </div>
      )}
    />
  );
}

function DealFlowEditor({ c, set }: { c: DealFlowContent; set: Setter<DealFlowContent> }) {
  return (
    <div className="space-y-4">
      <Field label="Kicker"><TextIn value={c.kicker} onChange={(kicker) => set({ kicker })} /></Field>
      <Field label="Headline"><TextIn value={c.title} onChange={(title) => set({ title })} /></Field>
      <Field label="Body"><AreaIn value={c.body} onChange={(body) => set({ body })} /></Field>
      <RepeatList
        label="Buyer & supplier lanes"
        items={c.lanes}
        onChange={(lanes) => set({ lanes })}
        blank={() => ({ role: "buyer" as const, title: "", body: "", points: [] })}
        render={(lane, patch) => (
          <>
            <Field label="Role">
              <select value={lane.role} onChange={(e) => patch({ role: e.target.value as "buyer" | "supplier" })} className={inputCls}>
                <option value="buyer">Buyer</option><option value="supplier">Supplier</option>
              </select>
            </Field>
            <Field label="Title"><TextIn value={lane.title} onChange={(title) => patch({ title })} /></Field>
            <Field label="Body"><AreaIn value={lane.body} onChange={(body) => patch({ body })} /></Field>
            <StringList label="Points" items={lane.points} onChange={(points) => patch({ points })} />
          </>
        )}
      />
      <RepeatList
        label="Deal stages"
        items={c.stages}
        onChange={(stages) => set({ stages })}
        blank={() => ({ label: "", note: "" })}
        render={(stage, patch) => (
          <>
            <Field label="Label"><TextIn value={stage.label} onChange={(label) => patch({ label })} /></Field>
            <Field label="Note"><TextIn value={stage.note} onChange={(note) => patch({ note })} /></Field>
          </>
        )}
      />
      <Field label="Honesty note"><AreaIn value={c.footnote} onChange={(footnote) => set({ footnote })} /></Field>
      <LinkIn label="Action" value={c.cta} onChange={(cta) => set({ cta })} />
    </div>
  );
}

function TrustLadderEditor({ c, set }: { c: TrustLadderContent; set: Setter<TrustLadderContent> }) {
  return (
    <div className="space-y-4">
      <Field label="Kicker"><TextIn value={c.kicker} onChange={(kicker) => set({ kicker })} /></Field>
      <Field label="Headline"><TextIn value={c.title} onChange={(title) => set({ title })} /></Field>
      <Field label="Body"><AreaIn value={c.body} onChange={(body) => set({ body })} /></Field>
      <Field label="Promise"><TextIn value={c.promise} onChange={(promise) => set({ promise })} /></Field>
      <RepeatList
        label="Verification levels"
        items={c.levels}
        onChange={(levels) => set({ levels })}
        blank={() => ({ number: "", label: "" })}
        render={(level, patch) => (
          <div className="grid gap-2 sm:grid-cols-[80px_1fr]">
            <Field label="Level"><TextIn value={level.number} onChange={(number) => patch({ number })} /></Field>
            <Field label="Label"><TextIn value={level.label} onChange={(label) => patch({ label })} /></Field>
          </div>
        )}
      />
      <RepeatList
        label="Supporting proof"
        items={c.proofs}
        onChange={(proofs) => set({ proofs })}
        blank={() => ({ title: "", body: "" })}
        render={(proof, patch) => (
          <>
            <Field label="Title"><TextIn value={proof.title} onChange={(title) => patch({ title })} /></Field>
            <Field label="Body"><AreaIn value={proof.body} onChange={(body) => patch({ body })} /></Field>
          </>
        )}
      />
    </div>
  );
}

function PricingTeaserEditor({ c, set }: { c: PricingTeaserContent; set: Setter<PricingTeaserContent> }) {
  return (
    <div className="space-y-4">
      <Field label="Kicker"><TextIn value={c.kicker} onChange={(kicker) => set({ kicker })} /></Field>
      <Field label="Headline"><TextIn value={c.title} onChange={(title) => set({ title })} /></Field>
      <Field label="Body"><AreaIn value={c.body} onChange={(body) => set({ body })} /></Field>
      <Field label="Free note"><TextIn value={c.freeNote} onChange={(freeNote) => set({ freeNote })} /></Field>
      <Field label="Refund note"><TextIn value={c.refundNote} onChange={(refundNote) => set({ refundNote })} /></Field>
      <Field label="Deletion note"><TextIn value={c.deleteNote} onChange={(deleteNote) => set({ deleteNote })} /></Field>
      <LinkIn label="Compare plans" value={c.cta} onChange={(cta) => set({ cta })} />
      <p className="text-[11px] text-ink-3">Plan names, prices and limits come from the shared pricing catalogue and cannot drift here.</p>
    </div>
  );
}

/* --------------------------------- switch --------------------------------- */

/**
 * The editor for one block.
 *
 * `onChange` hands back a whole replacement block rather than a patch, because
 * the union is discriminated on `type` and TypeScript cannot narrow a partial
 * across it — every branch below owns its own content type and returns a block
 * that is valid by construction.
 */
export function BlockEditor({
  block,
  onChange,
}: {
  block: LandingBlock;
  onChange: (next: LandingBlock) => void;
}) {
  switch (block.type) {
    case "hero":
      return (
        <HeroEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "why":
      return (
        <WhyEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "dealFlow":
      return (
        <DealFlowEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "trustLadder":
      return (
        <TrustLadderEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "networkFlow":
      return (
        <NetworkFlowEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "districts":
      return (
        <p className="text-[12.5px] text-ink-3">
          The marquee scrolls the real district names of Andhra Pradesh and Telangana, read from the
          app&rsquo;s own district list. There is nothing to write here — move it, or hide it.
        </p>
      );
    case "stats":
      return (
        <StatsEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "editorial":
      return (
        <EditorialEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "ownerNeeds":
      return (
        <OwnerNeedsEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "feature":
      return (
        <FeatureEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "supportTrio":
      return (
        <SupportTrioEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "mobile":
      return (
        <MobileEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "pricingTeaser":
      return (
        <PricingTeaserEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "closing":
      return (
        <ClosingEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
    case "footerNav":
      return (
        <FooterNavEditor
          c={block.content}
          set={(p) => onChange({ ...block, content: { ...block.content, ...p } })}
        />
      );
  }
}

/** One line describing what a block currently says, for the collapsed row. */
export function blockSummary(block: LandingBlock): string {
  switch (block.type) {
    case "hero":
      return block.content.title.replace(/\*/g, "").replace(/\s*\n\s*/g, " ");
    case "why":
      return block.content.title;
    case "dealFlow":
      return block.content.title;
    case "trustLadder":
      return block.content.title;
    case "networkFlow":
      return block.content.title.replace(/\*/g, "");
    case "districts":
      return "All 59 district and trade communities, scrolling";
    case "stats":
      return block.content.items.map((s) => s.value).join(" · ") || "No stats";
    case "editorial":
      return block.content.title.replace(/\*/g, "");
    case "ownerNeeds":
      return block.content.title.replace(/\*/g, "");
    case "feature":
      return `${FEATURE_PRESET_LABEL[block.content.preset]} — ${block.content.title}`;
    case "supportTrio":
      return block.content.cards.map((c) => c.title).join(" · ") || "No cards";
    case "mobile":
      return block.content.title;
    case "pricingTeaser":
      return block.content.title;
    case "closing":
      return block.content.title.replace(/\*/g, "");
    case "footerNav":
      return block.content.links.map((l) => l.label).join(" · ") || "No links";
  }
}
