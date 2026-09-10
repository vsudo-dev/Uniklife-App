/**
 * Who is in this group, and what may be done about it.
 *
 * Everything here goes through the RPCs rather than table writes: who may add,
 * who may promote, whether the room is full, and whether the last owner is
 * about to strand the group are all rules a client cannot be trusted to apply.
 * This screen's job is to ask, and to say plainly what came back.
 *
 * Leaving is a soft leave — the membership is retired, not deleted — so the
 * system trail in the thread stays attributable afterwards. That is why the
 * confirmation says the group can be rejoined rather than that it is gone.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Bullhorn,
  Crown,
  LogOut,
  ShieldCheck,
  UserMinus,
  UserPlus,
  Users,
  UsersGroup,
  Volume2,
  VolumeX,
  X,
} from "@/components/ui/app-icon";
import { Avatar } from "@/components/avatar";
import { Touchable } from "@/components/ui/press";
import { MemberPicker, type PickedPerson } from "@/components/chat/member-picker";
import { ProgrammeBadge } from "@/components/chat/badges";
import { useChatStyles } from "@/components/chat/styles";
import {
  addConversationMembers,
  leaveConversation,
  loadConversationMembers,
  removeConversationMember,
  setConversationMute,
  setConversationRole,
  subscribeConversationMembership,
  type ConversationDetail,
  type ConversationMember,
  type ParticipantRole,
} from "@/lib/chat";
import { confirm, toastError, toastSuccess } from "@/lib/feedback";
import { profilePath } from "@/lib/profiles";
import { router } from "expo-router";
import { useTheme } from "@/providers/theme-provider";

/** Eight hours: long enough to sleep through, short enough to forget about. */
const MUTE_MS = 8 * 60 * 60 * 1000;

const ROLE_LABEL: Record<ParticipantRole, string> = {
  owner: "OWNER",
  admin: "ADMIN",
  member: "MEMBER",
};

export function ConversationDetailSheet({
  detail,
  myId,
  onClose,
  onChanged,
  onLeft,
}: {
  detail: ConversationDetail;
  myId: string | null;
  onClose: () => void;
  /** Membership or my own settings changed — the thread reloads its header. */
  onChanged: () => void;
  /** I left. The thread is no longer mine to read; the caller navigates away. */
  onLeft: () => void;
}) {
  const { colors } = useTheme();
  const s = useChatStyles();
  const insets = useSafeAreaInsets();
  const [members, setMembers] = useState<ConversationMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<PickedPerson[]>([]);

  const load = useCallback(async () => {
    const res = await loadConversationMembers(detail.id, myId ?? "");
    setMembers(res.members);
    setLoading(false);
  }, [detail.id, myId]);

  useEffect(() => {
    void load();
    return subscribeConversationMembership(detail.id, () => void load());
  }, [detail.id, load]);

  const memberIds = useMemo(() => members.map((m) => m.userId), [members]);
  const channel = detail.kind === "channel" || detail.postPolicy === "admins";

  async function addPicked() {
    if (!picked.length || busy) return;
    setBusy(true);
    const res = await addConversationMembers(
      detail.id,
      picked.map((p) => p.id),
      "admin",
    );
    setBusy(false);
    if (res.error) {
      toastError("Could not add", res.error);
      return;
    }
    setPicked([]);
    setAdding(false);
    toastSuccess(
      res.added === 1 ? "1 person added" : `${res.added ?? 0} people added`,
      res.full ? "The group is now full." : undefined,
    );
    void load();
    onChanged();
  }

  async function remove(member: ConversationMember) {
    const ok = await confirm({
      title: `Remove ${member.name}?`,
      message:
        "They stop seeing new messages here. Everything they already said stays in the thread.",
      confirmLabel: "Remove",
      cancelLabel: "Keep",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    const res = await removeConversationMember(detail.id, member.userId);
    setBusy(false);
    if (!res.ok) {
      toastError("Could not remove", res.error);
      return;
    }
    void load();
    onChanged();
  }

  async function promote(member: ConversationMember, role: ParticipantRole) {
    setBusy(true);
    const res = await setConversationRole(detail.id, member.userId, role);
    setBusy(false);
    if (!res.ok) {
      toastError("Could not change role", res.error);
      return;
    }
    void load();
    onChanged();
  }

  async function toggleMute() {
    setBusy(true);
    const res = await setConversationMute(detail.id, detail.muted ? null : new Date(Date.now() + MUTE_MS));
    setBusy(false);
    if (!res.ok) {
      toastError("Could not change notifications", res.error);
      return;
    }
    toastSuccess(detail.muted ? "Notifications on" : "Muted for 8 hours");
    onChanged();
  }

  async function leave() {
    const ok = await confirm({
      title: `Leave ${detail.title}?`,
      message:
        "You stop receiving messages here. What you already posted stays, and an admin can add you back.",
      confirmLabel: "Leave",
      cancelLabel: "Stay",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    const res = await leaveConversation(detail.id);
    setBusy(false);
    if (!res.ok) {
      /* The sole owner is refused by the database, with the reason. Repeating it
         verbatim is better than a generic failure: the reason IS the next step. */
      toastError("Could not leave", res.error);
      return;
    }
    onLeft();
  }

  function openProfile(member: ConversationMember) {
    if (!member.userId) return;
    onClose();
    router.push(profilePath({ id: member.userId, selfId: myId }) as never);
  }

  const admins = members.filter((m) => m.role !== "member").length;

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.sheetScrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={s.sheetHandle} />

        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={s.sheetHero}>
            <View>
              <Avatar name={detail.title} uri={detail.avatarUrl} size={72} />
            </View>
            <Text style={s.sheetTitle}>{detail.title}</Text>
            <View style={s.sheetBadgeRow}>
              <View style={s.sheetChip}>
                {channel ? (
                  <Bullhorn size={12} color={colors.muted as string} weight="Outline" />
                ) : (
                  <UsersGroup size={12} color={colors.muted as string} weight="Outline" />
                )}
                <Text style={s.sheetChipText}>{channel ? "CHANNEL" : "GROUP"}</Text>
              </View>
              <View style={s.sheetChip}>
                <Users size={12} color={colors.muted as string} weight="Outline" />
                <Text style={s.sheetChipText}>
                  {detail.memberCount === 1 ? "1 MEMBER" : `${detail.memberCount} MEMBERS`}
                </Text>
              </View>
              <ProgrammeBadge programme={detail.programme} />
            </View>
            {detail.description ? (
              <Text style={s.sheetSub}>{detail.description}</Text>
            ) : null}
            {channel ? (
              <Text style={s.sheetSub}>
                {detail.canPost
                  ? "You can post here. Everyone else reads."
                  : "Only admins can post here."}
              </Text>
            ) : null}
          </View>

          <View style={s.sheetActions}>
            <Touchable
              style={s.sheetAction}
              onPress={() => void toggleMute()}
              disabled={busy}
              haptics="selection"
              accessibilityLabel={detail.muted ? "Unmute this conversation" : "Mute for 8 hours"}
            >
              {detail.muted ? (
                <VolumeX size={19} color={colors.muted as string} weight="Outline" />
              ) : (
                <Volume2 size={19} color={colors.muted as string} weight="Outline" />
              )}
              <Text style={s.sheetActionText}>{detail.muted ? "Unmute" : "Mute 8h"}</Text>
            </Touchable>

            {detail.canManage ? (
              <Touchable
                style={s.sheetAction}
                onPress={() => setAdding((v) => !v)}
                haptics="selection"
                selected={adding}
                accessibilityLabel="Add people"
              >
                <UserPlus size={19} color={colors.blue as string} weight="Outline" />
                <Text style={s.sheetActionText}>Add people</Text>
              </Touchable>
            ) : null}

            <Touchable
              style={[s.sheetAction, s.sheetActionDanger]}
              onPress={() => void leave()}
              disabled={busy}
              haptics="warning"
              accessibilityLabel="Leave this conversation"
            >
              <LogOut size={19} color={colors.danger as string} weight="Outline" />
              <Text style={[s.sheetActionText, s.sheetActionTextDanger]}>Leave</Text>
            </Touchable>
          </View>

          {adding && detail.canManage ? (
            <View>
              <MemberPicker
                selfId={myId}
                excludeIds={memberIds}
                picked={picked}
                onPickedChange={setPicked}
                placeholder="Who should join?"
              />
              <Touchable
                style={[s.sheetPrimary, (!picked.length || busy) && s.sheetPrimaryOff]}
                disabled={!picked.length || busy}
                onPress={() => void addPicked()}
                haptics="success"
                accessibilityLabel="Add the selected people"
              >
                {busy ? (
                  <ActivityIndicator size="small" color={colors.white as string} />
                ) : (
                  <UserPlus size={17} color={colors.white as string} weight="Outline" />
                )}
                <Text style={s.sheetPrimaryText}>
                  {picked.length ? `Add ${picked.length}` : "Add"}
                </Text>
              </Touchable>
            </View>
          ) : null}

          <View style={s.sheetSectionRow}>
            <Text style={s.sheetSection}>
              {admins === 1 ? "1 ADMIN" : `${admins} ADMINS`} · {members.length} SHOWN
            </Text>
            <Touchable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
              <X size={18} color={colors.muted3 as string} weight="Outline" />
            </Touchable>
          </View>

          {loading ? (
            <ActivityIndicator color={colors.blue} style={{ marginVertical: 24 }} />
          ) : members.length === 0 ? (
            <Text style={s.sheetEmpty}>Nobody here yet.</Text>
          ) : (
            members.map((m) => (
              <View key={m.userId} style={s.memberRow}>
                <Touchable
                  onPress={() => openProfile(m)}
                  scaleTo={0.94}
                  accessibilityLabel={`${m.name} profile`}
                >
                  <Avatar name={m.name} uri={m.avatarUrl} size={44} />
                </Touchable>
                <View style={s.memberBody}>
                  <Text style={s.memberName} numberOfLines={1}>
                    {m.name}
                    {m.isMe ? " (you)" : ""}
                  </Text>
                  <Text style={s.memberMeta} numberOfLines={1}>
                    {m.headline ||
                      (m.joinSource === "programme" || m.joinSource === "import"
                        ? "Added by the Uniklife team"
                        : m.handle
                          ? `@${m.handle}`
                          : "Member")}
                  </Text>
                </View>

                {m.role !== "member" ? (
                  <View style={s.rolePill}>
                    <Text style={s.rolePillText}>{ROLE_LABEL[m.role]}</Text>
                  </View>
                ) : null}

                {detail.canManage && !m.isMe ? (
                  <>
                    <Touchable
                      style={s.memberBtn}
                      onPress={() => void promote(m, m.role === "member" ? "admin" : "member")}
                      disabled={busy}
                      hitSlop={6}
                      haptics="selection"
                      accessibilityLabel={
                        m.role === "member" ? `Make ${m.name} an admin` : `Make ${m.name} a member`
                      }
                    >
                      {m.role === "owner" ? (
                        <Crown size={17} color={colors.gold as string} weight="Filled" />
                      ) : m.role === "admin" ? (
                        <ShieldCheck size={17} color={colors.blue as string} weight="Filled" />
                      ) : (
                        <ShieldCheck size={17} color={colors.muted3 as string} weight="Outline" />
                      )}
                    </Touchable>
                    <Touchable
                      style={s.memberBtn}
                      onPress={() => void remove(m)}
                      disabled={busy}
                      hitSlop={6}
                      haptics="warning"
                      accessibilityLabel={`Remove ${m.name}`}
                    >
                      <UserMinus size={17} color={colors.danger as string} weight="Outline" />
                    </Touchable>
                  </>
                ) : null}
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}
