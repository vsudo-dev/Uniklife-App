/**
 * Weekly opening hours editor — the mobile counterpart of the web
 * BusinessHoursEditor (frontend/src/components/business/business-hours-editor.tsx).
 *
 * Writes the same `businesses.hours` jsonb shape the directory already reads for
 * "Open now" and the today-hours label, so hours set here behave identically on
 * web. Times are plain "HH:MM" strings, matching parseBusinessHours.
 *
 * A native time picker would mean another native dependency and a dev-client
 * rebuild, so this uses stepped time chips instead — coarser than a wheel, but
 * business hours land on half-hours in practice and it ships without a rebuild.
 */
import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { Clock, Copy } from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import {
  isOpenNow,
  type BusinessHours,
  type DayHours,
  type DayKey,
} from "@/lib/businesses";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

const DAYS: { key: DayKey; label: string; short: string }[] = [
  { key: "mon", label: "Monday", short: "Mon" },
  { key: "tue", label: "Tuesday", short: "Tue" },
  { key: "wed", label: "Wednesday", short: "Wed" },
  { key: "thu", label: "Thursday", short: "Thu" },
  { key: "fri", label: "Friday", short: "Fri" },
  { key: "sat", label: "Saturday", short: "Sat" },
  { key: "sun", label: "Sunday", short: "Sun" },
];

/** Half-hour steps from 00:00 to 23:30, plus 24:00 so "closes midnight" works. */
const TIMES: string[] = (() => {
  const out: string[] = [];
  for (let h = 0; h < 24; h++) {
    out.push(`${String(h).padStart(2, "0")}:00`);
    out.push(`${String(h).padStart(2, "0")}:30`);
  }
  out.push("24:00");
  return out;
})();

export const DEFAULT_HOURS: BusinessHours = {
  mon: { open: "09:00", close: "18:00", closed: false },
  tue: { open: "09:00", close: "18:00", closed: false },
  wed: { open: "09:00", close: "18:00", closed: false },
  thu: { open: "09:00", close: "18:00", closed: false },
  fri: { open: "09:00", close: "18:00", closed: false },
  sat: { open: "09:00", close: "14:00", closed: false },
  sun: { open: "09:00", close: "18:00", closed: true },
};

export function BusinessHoursEditor({
  value,
  onChange,
}: {
  value: BusinessHours;
  onChange: (next: BusinessHours) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [editing, setEditing] = useState<{ day: DayKey; field: "open" | "close" } | null>(null);

  const open = useMemo(() => isOpenNow(value), [value]);

  function setDay(key: DayKey, patch: Partial<DayHours>) {
    onChange({ ...value, [key]: { ...value[key], ...patch } });
  }

  function toggleDay(key: DayKey, isOpenDay: boolean) {
    if (!isOpenDay) {
      setDay(key, { closed: true });
      return;
    }
    // Re-opening a day: restore sane times rather than whatever 00:00 was left.
    const d = value[key];
    setDay(key, {
      closed: false,
      open: d.open && d.open !== "00:00" ? d.open : "09:00",
      close: d.close && d.close !== "00:00" ? d.close : "18:00",
    });
  }

  /** Copy Monday across Tue–Fri — the most common real-world pattern. */
  function applyToWeekdays() {
    const mon = value.mon;
    const next = { ...value };
    for (const k of ["tue", "wed", "thu", "fri"] as DayKey[]) {
      next[k] = { ...mon };
    }
    onChange(next);
  }

  return (
    <View style={s.wrap}>
      <View style={s.head}>
        <Clock size={15} color={colors.blue} strokeWidth={2} />
        <Text style={s.title}>Opening hours</Text>
        <View
          style={[
            s.statusPill,
            {
              backgroundColor:
                open === true ? colors.softMint : open === false ? colors.card2 : colors.softOrange,
            },
          ]}
        >
          <Text
            style={[
              s.statusText,
              {
                color:
                  open === true ? colors.green : open === false ? colors.muted : colors.orange,
              },
            ]}
          >
            {open === true ? "Open now" : open === false ? "Closed now" : "Not set"}
          </Text>
        </View>
      </View>

      <Touchable
        onPress={applyToWeekdays}
        scaleTo={1}
        dimTo={0.6}
        hitSlop={8}
        haptics="selection"
        accessibilityLabel="Copy Monday hours to Tuesday through Friday"
        style={s.copyRow}
      >
        <Copy size={13} color={colors.blue} strokeWidth={2} />
        <Text style={s.copyText}>Copy Monday to Tue–Fri</Text>
      </Touchable>

      {DAYS.map(({ key, label, short }) => {
        const d = value[key];
        const isOpenDay = !d.closed;
        return (
          <View key={key} style={s.dayBlock}>
            <View style={s.dayRow}>
              <Text style={s.dayLabel}>{short}</Text>
              <Text style={[s.dayTimes, !isOpenDay && { color: colors.muted3 }]}>
                {isOpenDay ? `${d.open} – ${d.close}` : "Closed"}
              </Text>
              <Switch
                value={isOpenDay}
                onValueChange={(v) => toggleDay(key, v)}
                trackColor={{ false: colors.borderStrong, true: colors.blue }}
                thumbColor="#fff"
                ios_backgroundColor={colors.borderStrong}
                accessibilityLabel={`${label} open`}
              />
            </View>

            {isOpenDay ? (
              <View style={s.timeRow}>
                {(["open", "close"] as const).map((field) => {
                  const active = editing?.day === key && editing.field === field;
                  return (
                    <Touchable
                      key={field}
                      onPress={() => setEditing(active ? null : { day: key, field })}
                      haptics="selection"
                      scaleTo={0.95}
                      selected={active}
                      accessibilityLabel={`${label} ${field === "open" ? "opens" : "closes"} at ${d[field]}`}
                      style={[s.timeChip, active && s.timeChipOn]}
                    >
                      <Text style={s.timeChipLabel}>
                        {field === "open" ? "Opens" : "Closes"}
                      </Text>
                      <Text style={[s.timeChipValue, active && { color: colors.blue }]}>
                        {d[field]}
                      </Text>
                    </Touchable>
                  );
                })}
              </View>
            ) : null}

            {editing?.day === key && isOpenDay ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.picker}
                keyboardShouldPersistTaps="handled"
              >
                {TIMES.map((t) => {
                  const on = d[editing.field] === t;
                  return (
                    <Touchable
                      key={t}
                      onPress={() => setDay(key, { [editing.field]: t })}
                      haptics={on ? null : "selection"}
                      scaleTo={0.9}
                      dimTo={on ? 1 : 0.65}
                      selected={on}
                      accessibilityLabel={t}
                      style={[s.pickChip, on && s.pickChipOn]}
                    >
                      <Text style={[s.pickChipText, on && s.pickChipTextOn]}>{t}</Text>
                    </Touchable>
                  );
                })}
              </ScrollView>
            ) : null}
          </View>
        );
      })}

      <View style={s.noteWrap}>
        <Text style={s.noteLabel}>Note (optional)</Text>
        <TextInput
          value={value.note ?? ""}
          onChangeText={(note) => onChange({ ...value, note })}
          placeholder="e.g. Closed on public holidays"
          placeholderTextColor={colors.muted3}
          style={s.noteInput}
        />
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  wrap: {
    gap: 10,
    backgroundColor: c.card,
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    padding: 14,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 7 },
  title: { flex: 1, color: c.text, fontSize: 14, fontWeight: "800" },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  statusText: { fontSize: 11, fontWeight: "800" },
  copyRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  copyText: { color: c.blue, fontSize: 12, fontWeight: "700" },
  dayBlock: {
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  dayRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  dayLabel: { width: 34, color: c.text, fontSize: 14, fontWeight: "800" },
  dayTimes: {
    flex: 1,
    color: c.muted,
    fontSize: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  timeRow: { flexDirection: "row", gap: 8 },
  timeChip: {
    flex: 1,
    gap: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    borderCurve: "continuous",
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  timeChipOn: { borderColor: c.blue, backgroundColor: c.blueSoft },
  timeChipLabel: { color: c.muted, fontSize: 11, fontWeight: "800" },
  timeChipValue: {
    color: c.text,
    fontSize: 14,
    fontWeight: "800",
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  picker: { gap: 6, paddingVertical: 2 },
  pickChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    borderCurve: "continuous",
    backgroundColor: c.card2,
  },
  pickChipOn: { backgroundColor: c.blue },
  pickChipText: {
    color: c.muted,
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  pickChipTextOn: { color: "#FFFFFF" },
  noteWrap: {
    gap: 5,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  noteLabel: { color: c.muted, fontSize: 11, fontWeight: "800" },
  noteInput: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderCurve: "continuous",
    backgroundColor: c.inputBg,
    color: c.text,
    fontSize: 14,
  },
}));
