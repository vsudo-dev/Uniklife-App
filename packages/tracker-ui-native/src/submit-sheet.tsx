import { useEffect, useState } from "react";
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import type { SubmissionScope } from "@uniklife/tracker-core";
import { useSubmit, useTrackerConfig } from "@uniklife/tracker-data";
import { Button, RADIUS, useStyles, useTheme } from "./primitives";

type Draft = { uri: string; name: string; type: string };

/**
 * Weekly and daily proof in one sheet.
 *
 * Opens on the week or day it was given — never week 1 — and the hardware /
 * gesture Back closes the sheet rather than leaving the screen, which is what
 * `Modal.onRequestClose` gives us for free. The scope is stated in the title,
 * and when both proofs are enabled it is switchable, so nobody sends a daily
 * photo believing it was the week's submission.
 */
export function SubmitSheet(props: {
  open: boolean;
  onClose: () => void;
  scope: SubmissionScope;
  week?: number;
  day?: number;
  habitKey?: string | null;
  onDone?: (id: string) => void;
}) {
  const s = useStyles();
  const t = useTheme();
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

  const canSwitch = features.weeklyProof && features.dailyProof && props.week != null && props.day != null;

  async function pick() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: true,
      selectionLimit: Math.max(1, 10 - drafts.length),
      quality: 1,
    });
    if (res.canceled) return;
    setDrafts((d) => [
      ...d,
      ...res.assets.map((a: ImagePicker.ImagePickerAsset, i: number) => ({
        uri: a.uri,
        name: a.fileName ?? `proof-${Date.now()}-${i}.${a.type === "video" ? "mp4" : "jpg"}`,
        type: a.mimeType ?? (a.type === "video" ? "video/mp4" : "image/jpeg"),
      })),
    ]);
  }

  return (
    <Modal visible={props.open} animationType="slide" transparent onRequestClose={props.onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={{ backgroundColor: t.surface, borderTopLeftRadius: t.radius, borderTopRightRadius: t.radius, padding: 20, maxHeight: "88%", gap: 12 }}>
            <View style={s.between}>
              <Text style={s.h2}>{scope === "weekly" ? `Week ${props.week} proof` : `Day ${props.day} proof`}</Text>
              <Pressable accessibilityLabel="Close" onPress={props.onClose}>
                <Ionicons name="close" size={22} color={t.text} />
              </Pressable>
            </View>

            {canSwitch && (
              <View style={s.row}>
                <Button title="Weekly" compact variant={scope === "weekly" ? "primary" : "default"} onPress={() => setScope("weekly")} />
                <Button title="Daily" compact variant={scope === "daily" ? "primary" : "default"} onPress={() => setScope("daily")} />
              </View>
            )}

            <TextInput
              style={[s.input, { minHeight: 96, textAlignVertical: "top" }]}
              multiline
              value={note}
              onChangeText={setNote}
              placeholder={scope === "weekly" ? "What did you do this week?" : "What did you do today?"}
              placeholderTextColor={t.textMuted}
            />

            <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
              {drafts.map((d, i) => (
                <Pressable key={d.uri} onPress={() => setDrafts((all) => all.filter((_, j) => j !== i))} accessibilityLabel={`Remove ${d.name}`}>
                  <Image source={{ uri: d.uri }} style={{ width: 84, height: 84, borderRadius: RADIUS.sm, backgroundColor: t.surfaceAlt }} />
                </Pressable>
              ))}
              {drafts.length < 10 && (
                <Pressable
                  onPress={pick}
                  style={{ width: 84, height: 84, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: t.border, alignItems: "center", justifyContent: "center" }}
                >
                  <Ionicons name="add" size={24} color={t.textMuted} />
                </Pressable>
              )}
            </ScrollView>

            {error ? <Text style={s.error}>{error}</Text> : null}
            {progress ? (
              <Text style={s.muted}>
                Uploading {progress.done}/{progress.total}…
              </Text>
            ) : null}

            <View style={[s.row, { justifyContent: "flex-end" }]}>
              <Button title="Close" onPress={props.onClose} disabled={busy} />
              <Button
                title={busy ? "Sending…" : "Submit"}
                variant="primary"
                busy={busy}
                onPress={async () => {
                  const r = await submit({
                    note,
                    files: drafts.map((d) => ({ file: { uri: d.uri, name: d.name, type: d.type }, name: d.name, contentType: d.type })),
                    week: props.week,
                    day: props.day,
                    habitKey: props.habitKey ?? null,
                  });
                  if (r) {
                    props.onDone?.(r.id);
                    props.onClose();
                  }
                }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}
