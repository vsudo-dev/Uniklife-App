/**
 * Host an event — its own screen, matching the web sheet.
 *
 * An event owns a date, a time, a mode, a venue and a price. None of that belongs in a
 * status box, which is what it used to share. It writes a real events row, so the event
 * appears on the events page and takes RSVPs — before this, hosting an event on mobile
 * produced only a feed post that scrolled away.
 */
import { useState } from "react";
import { router } from "expo-router";
import {
  ChipRow,
  CreateSheetScreen,
  Field,
  PhotoRow,
  TextField,
  uploadPhotos,
  type LocalPhoto,
} from "@/components/create-sheet";
import { createEventRow } from "@/lib/events";
import { FEATURE, blockedReason } from "@/lib/entitlements";
import { supabase } from "@/lib/supabase";
import { toastError, toastSuccess } from "@/lib/feedback";
import { useSession } from "@/providers/session-provider";

const CATEGORIES = ["Meetup", "Webinar", "Conference", "Expo", "Networking", "Workshop"];

export default function EventScreen() {
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const [title, setTitle] = useState("");
  const [about, setAbout] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [mode, setMode] = useState<"In-person" | "Online">("In-person");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [venue, setVenue] = useState("");
  const [city, setCity] = useState("");
  const [price, setPrice] = useState("");
  const [cover, setCover] = useState<LocalPhoto[]>([]);
  const [saving, setSaving] = useState(false);

  const canSubmit = title.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date.trim());

  async function submit() {
    if (!canSubmit || !userId) return;
    setSaving(true);
    try {
      // Checked before the cover upload — denying afterwards would have already
      // spent the user's bandwidth and left an orphan file in storage.
      const blocked = await blockedReason(FEATURE.eventsCreate);
      if (blocked) {
        toastError("Not on your plan", blocked);
        return;
      }
      const [coverUrl] = await uploadPhotos(cover);
      const ev = await createEventRow({
        hostId: userId,
        title: title.trim(),
        about: about.trim(),
        category,
        mode,
        date: date.trim(),
        time: time.trim(),
        venue: venue.trim(),
        city: city.trim(),
        price: price.trim(),
        coverUrl: coverUrl ?? null,
      });
      if (ev.error || !ev.eventId) {
        toastError("Could not create the event", ev.error || "Please try again");
        return;
      }

      // The events row is the record; this is the announcement.
      await supabase!.from("posts").insert({
        author_id: userId,
        kind: "update",
        // post_kind has no event member, so the link is what tells the feed this
        // announces an event rather than being someone status update (0147).
        event_id: ev.eventId,
        text: [title.trim(), [date.trim(), time.trim()].filter(Boolean).join(" "), venue.trim(), about.trim()]
          .filter(Boolean)
          .join("\n"),
        visibility: "public",
      });

      toastSuccess("Event published", "It is live on the events page.");
      router.back();
    } finally {
      setSaving(false);
    }
  }

  return (
    <CreateSheetScreen
      title="Host an event"
      subtitle="Meetups, webinars and expos"
      actionLabel="Publish event"
      actionIcon="calendar-outline"
      canSubmit={canSubmit}
      submitting={saving}
      onSubmit={() => void submit()}
    >
      <Field label="Event name">
        <TextField
          value={title}
          onChangeText={setTitle}
          placeholder="Kochi Exporters Meetup"
          autoFocus
        />
      </Field>

      <Field label="Date" hint="Year-month-day, e.g. 2026-08-14">
        <TextField value={date} onChangeText={setDate} placeholder="2026-08-14" />
      </Field>

      <Field label="Start time" hint="24-hour. Left blank, the event starts at 10:00.">
        <TextField value={time} onChangeText={setTime} placeholder="18:30" />
      </Field>

      <Field label="How is it held?">
        <ChipRow
          options={[
            { id: "In-person" as const, label: "In-person" },
            { id: "Online" as const, label: "Online" },
          ]}
          value={mode}
          onChange={setMode}
        />
      </Field>

      <Field label={mode === "Online" ? "Joining link" : "Venue"}>
        <TextField
          value={venue}
          onChangeText={setVenue}
          placeholder={mode === "Online" ? "https://meet…" : "Bolgatty Palace"}
        />
      </Field>

      <Field label="City">
        <TextField value={city} onChangeText={setCity} placeholder="Kochi" />
      </Field>

      <Field label="Category">
        <ChipRow
          options={CATEGORIES.map((c) => ({ id: c, label: c }))}
          value={category}
          onChange={setCategory}
        />
      </Field>

      <Field label="Ticket price">
        <TextField value={price} onChangeText={setPrice} placeholder="Free" />
      </Field>

      <Field label="About">
        <TextField
          value={about}
          onChangeText={setAbout}
          placeholder="Who it is for and what happens."
          multiline
        />
      </Field>

      <PhotoRow photos={cover} setPhotos={setCover} max={1} label="Cover image" />
    </CreateSheetScreen>
  );
}
