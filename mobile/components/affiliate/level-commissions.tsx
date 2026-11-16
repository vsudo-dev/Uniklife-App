/* Per-level commission table for the Refer screen (BOSS…VKM), from the
   membership offers already loaded by loadAffiliateHome. Commission goes to the
   direct referrer only — on every level the person they referred enrols in
   later. No uplines. Mirrors the web /refer table. */
import { Text, View } from "react-native";

import { Card, SectionHead } from "@/components/affiliate/kit";
import { commissionLabel, estimatedEarning, formatInr, MEMBER_LEVEL_KEYS, type AffiliateOffer } from "@/lib/affiliates";
import { useTheme } from "@/providers/theme-provider";

export function LevelCommissionTable({ offers }: { offers: AffiliateOffer[] }) {
  const { colors } = useTheme();
  const rows = MEMBER_LEVEL_KEYS.map((lvl) => ({
    lvl,
    offer: offers.find((o) => o.kind === "membership" && o.level === lvl && o.active) ?? null,
  })).filter((r) => r.offer);
  if (!rows.length) return null;
  const cell = { fontSize: 13, color: colors.text } as const;
  const head = { fontSize: 11, fontWeight: "800" as const, color: colors.muted, letterSpacing: 0.5 };
  return (
    <View style={{ marginBottom: 16 }}>
      <SectionHead
        title="What you earn per level"
        hint="You earn on every level the person you referred enrols in — now and later — as long as they joined through your link. Only the direct referrer is paid; there are no uplines."
      />
      <Card>
        <View style={{ flexDirection: "row", paddingBottom: 8 }}>
          <Text style={[head, { flex: 1 }]}>LEVEL</Text>
          <Text style={[head, { flex: 1, textAlign: "right" }]}>ENROLMENT</Text>
          <Text style={[head, { flex: 1.4, textAlign: "right" }]}>YOU EARN</Text>
        </View>
        {rows.map(({ lvl, offer }) => (
          <View
            key={lvl}
            style={{ flexDirection: "row", alignItems: "center", paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.hairline }}
          >
            <Text style={[cell, { flex: 1, fontWeight: "800" }]}>{lvl.toUpperCase()}</Text>
            <Text style={[cell, { flex: 1, textAlign: "right" }]}>{formatInr(offer!.priceInr)}</Text>
            <View style={{ flex: 1.4, alignItems: "flex-end" }}>
              <Text style={[cell, { fontWeight: "800", color: colors.events }]}>{formatInr(estimatedEarning(offer!))}</Text>
              <Text style={{ fontSize: 11, color: colors.muted }}>{commissionLabel(offer!)}</Text>
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}
