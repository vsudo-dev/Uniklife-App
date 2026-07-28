/**
 * Create a community — its own screen, matching the web sheet.
 *
 * Only what a new community needs. This used to sit behind a "post to communities /
 * create one" toggle inside the post composer, so creating a group meant first finding
 * the composer, then a chip, then a mode switch.
 *
 * Nothing here can make a community official — that flag is staff-only and pinned by a
 * database trigger, so a member-created community is always unverified regardless of
 * what any client sends.
 */
import { useState } from "react";
import { router } from "expo-router";
import {
  ChipRow,
  CreateSheetScreen,
  Field,
  TextField,
} from "@/components/create-sheet";
import { createCommunity } from "@/lib/communities";
import { toastError, toastSuccess } from "@/lib/feedback";
import { purgeAfterDelete } from "@/lib/purge";

export default function CommunityScreen() {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Business");
  const [blurb, setBlurb] = useState("");
  const [location, setLocation] = useState("");
  const [saving, setSaving] = useState(false);

  const canSubmit = name.trim().length > 1;

  async function submit() {
    if (!canSubmit) return;
    setSaving(true);
    try {
      const res = await createCommunity({
        name: name.trim(),
        category: category.trim() || "Business",
        blurb: blurb.trim() || undefined,
        location: location.trim() || undefined,
      });
      if (res.error || !res.community) {
        toastError("Could not create", res.error || "Please try again");
        return;
      }
      // The communities list is cached; without this the new group is missing until the
      // cache expires, which reads as the create having failed.
      purgeAfterDelete("community");
      toastSuccess(`${name.trim()} created`);
      router.replace(`/community/${res.community.slug}` as never);
    } finally {
      setSaving(false);
    }
  }

  return (
    <CreateSheetScreen
      title="Create a community"
      subtitle="A space for your industry, city or trade"
      actionLabel="Create community"
      actionIcon="people-outline"
      canSubmit={canSubmit}
      submitting={saving}
      onSubmit={() => void submit()}
    >
      <Field label="Community name">
        <TextField
          value={name}
          onChangeText={setName}
          placeholder="Kochi Textile Exporters"
          autoFocus
        />
      </Field>

      <Field label="Category">
        <ChipRow
          options={["Business", "Industry", "City", "Trade", "Learning"].map((c) => ({
            id: c,
            label: c,
          }))}
          value={category}
          onChange={setCategory}
        />
      </Field>

      <Field label="What is it for?">
        <TextField
          value={blurb}
          onChangeText={setBlurb}
          placeholder="Who should join and what you will discuss."
          multiline
        />
      </Field>

      <Field label="Based in" hint="Optional">
        <TextField value={location} onChangeText={setLocation} placeholder="Kochi" />
      </Field>
    </CreateSheetScreen>
  );
}
