/**
 * Invite landing — the destination for a shared /i/<code> link.
 *
 * Like /post/<id>, this route did not exist, so the app's most-shared link type
 * fell through to the app/[feature]/[id] catch-all and rendered a placeholder
 * titled with the raw invite code. Mirrors the web InviteLanding: resolve who
 * the code belongs to, park the code for signup attribution, then send the
 * visitor to signup (or straight to the feed if they are already a member).
 *
 * ONE LINK, TWO PROGRAMMES
 *
 * The same string can be both an invite code and an affiliate code —
 * `affiliate_apply` deliberately reuses a member's existing referral code so a
 * link they already shared keeps working. So this screen records BOTH, into
 * separate stores that never see each other's ledger:
 *
 *   rememberRefCode   → `ub-ref-code`, claimed at signup for the invite bonus
 *   captureAffiliate… → `ub-aff` + one `affiliate_clicks` row, read at checkout
 *
 * Each side no-ops when the code does not belong to it, so a plain invite link
 * writes no click and an affiliate link with no invite row still shows the
 * generic welcome.
 */
import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Gift, Sparkles, Award } from "@/components/ui/app-icon";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { Btn } from "@/components/ui/press";
import { captureAffiliateFromLink } from "@/lib/affiliates";
import { alpha } from "@/lib/color";
import {
  formatInr,
  rememberRefCode,
  resolveInviteCode,
  type ReferralProgramSettings,
} from "@/lib/referrals";
import { createThemedStyles } from "@/lib/themed-styles";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";

export default function InviteCodeScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { code, offer } = useLocalSearchParams<{ code: string; offer?: string }>();
  const { session } = useSession();
  const signedIn = !!session?.user?.id;
  const H = glassHeaderHeight(insets.top);

  const [loading, setLoading] = useState(true);
  const [referrerName, setReferrerName] = useState("A Uniklife member");
  const [resolved, setResolved] = useState(String(code ?? "").toUpperCase());
  const [settings, setSettings] = useState<ReferralProgramSettings | null>(null);

  // The affiliate half runs first and does not wait on the invite lookup: the
  // click is only worth counting if it is recorded when it happened, and the
  // RPC quietly returns ok:false for a code that is not an active partner's.
  useEffect(() => {
    const raw = String(code ?? "").trim();
    if (!raw) return;
    captureAffiliateFromLink(raw, {
      offerSlug: typeof offer === "string" ? offer : null,
      landedOn: `/i/${raw}`,
    });
  }, [code, offer]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void resolveInviteCode(String(code ?? "")).then((res) => {
      if (!alive) return;
      setReferrerName(res.referrerName || "A Uniklife member");
      setResolved(res.code || String(code ?? "").toUpperCase());
      setSettings(res.settings);
      // Parked before the user decides, so the code survives the OTP round-trip
      // and an app restart during signup.
      if (res.code) rememberRefCode(res.code);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [code]);

  const firstName = referrerName.split(" ")[0] || "They";
  const bonus = settings?.inviteeBonusLabel?.trim();

  return (
    <View style={s.page}>
      <View style={[s.body, { paddingTop: H + 8 }]}>
        {loading ? (
          <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />
        ) : (
          <>
            <LinearGradient
              colors={[alpha(colors.blue, 0.16), alpha(colors.ai, 0.12)]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={s.hero}
            >
              <View style={[s.heroIcon, { backgroundColor: alpha(colors.blue, 0.16) }]}>
                <Gift size={28} color={colors.blue} strokeWidth={2} />
              </View>
              <Text style={s.heroTitle}>
                {referrerName} invited you to Uniklife
              </Text>
              <Text style={s.heroCopy}>
                India&apos;s business network — find buyers and suppliers, list your
                catalogue, and grow with verified businesses.
              </Text>
              <View style={[s.codePill, { backgroundColor: alpha(colors.blue, 0.12) }]}>
                <Text style={[s.codeText, { color: colors.blue }]}>
                  Invite {resolved}
                </Text>
              </View>
            </LinearGradient>

            {bonus ? (
              <View style={s.perk}>
                <Sparkles size={18} color={colors.ai} strokeWidth={2} />
                <Text style={s.perkText}>{bonus}</Text>
              </View>
            ) : null}
            {settings?.perActivatedInr ? (
              <View style={s.perk}>
                <Award size={18} color={colors.blue} strokeWidth={2} />
                <Text style={s.perkText}>
                  Activate your business profile — {firstName} earns{" "}
                  {formatInr(settings.perActivatedInr)}
                </Text>
              </View>
            ) : null}

            <View style={s.actions}>
              {signedIn ? (
                <>
                  <Text style={s.already}>
                    You&apos;re already on Uniklife — this invite applies to new
                    members only.
                  </Text>
                  <Btn
                    label="Go to feed"
                    size="lg"
                    block
                    onPress={() => router.replace("/home" as never)}
                  />
                  <Btn
                    label="Invite people you know"
                    size="lg"
                    variant="tonal"
                    block
                    onPress={() => router.replace("/refer" as never)}
                  />
                </>
              ) : (
                <>
                  <Btn
                    label="Create your free account"
                    size="lg"
                    block
                    onPress={() =>
                      router.replace(
                        `/(auth)/signup?ref=${encodeURIComponent(resolved)}` as never,
                      )
                    }
                  />
                  <Btn
                    label="I already have an account"
                    size="lg"
                    variant="tonal"
                    block
                    onPress={() => router.replace("/(auth)/login" as never)}
                  />
                </>
              )}
            </View>
          </>
        )}
      </View>

      <GlassHeader title="You're invited" subtitle={resolved || undefined} />
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, paddingHorizontal: 18 },
  hero: {
    borderRadius: 22,
    borderCurve: "continuous",
    padding: 20,
    alignItems: "center",
  },
  heroIcon: {
    height: 58,
    width: 58,
    borderRadius: 18,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 14,
    letterSpacing: -0.4,
  },
  heroCopy: {
    color: colors.muted,
    textAlign: "center",
    lineHeight: 21,
    marginTop: 8,
  },
  codePill: {
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  codeText: { fontSize: 14, fontWeight: "800", letterSpacing: 0.4 },
  perk: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 14,
    paddingHorizontal: 4,
  },
  perkText: { color: colors.text, flex: 1, lineHeight: 20 },
  actions: { marginTop: 26, gap: 10 },
  already: {
    color: colors.muted,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 4,
  },
}));
