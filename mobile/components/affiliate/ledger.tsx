/**
 * The money half of the portal: what has been credited, and what has been paid.
 *
 * TWO KINDS OF NUMBER, NEVER ADDED TOGETHER
 *
 * A credit that is still inside the offer's refund window is not money the
 * partner has. It can be reversed, and partners who were shown one blended
 * "earnings" figure spent it and then argued about it. So a pending credit says
 * the date it clears, and only approved credits feed the payout figure the
 * button is allowed to draw on.
 *
 * Nothing here moves money. `requestPayout` asks; the database checks the
 * ledger, the floor and the partner's status, and can say no.
 */
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { AppIcon, Check, Wallet } from "@/components/ui/app-icon";
import { Meter } from "@/components/ui/motion";
import { Touchable } from "@/components/ui/press";
import {
  BottomSheet,
  Choice,
  EmptyBox,
  Field,
  Note,
  Pill,
  StatTile,
} from "@/components/affiliate/kit";
import {
  MIN_PAYOUT_INR,
  formatInr,
  requestPayout,
  savePayoutDetails,
  type AffiliateBalances,
  type AffiliateConversion,
  type AffiliatePartner,
  type AffiliatePayout,
} from "@/lib/affiliates";
import { alpha } from "@/lib/color";
import { toastError, toastSuccess } from "@/lib/feedback";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

const CONVERSION_LABEL: Record<AffiliateConversion["status"], string> = {
  pending: "Holding",
  approved: "Cleared",
  paid: "Paid out",
  reversed: "Reversed",
};

const PAYOUT_LABEL: Record<AffiliatePayout["status"], string> = {
  requested: "Requested",
  processing: "Processing",
  paid: "Paid",
  rejected: "Declined",
};

export function dayLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/* ---------------------------------------------------------------- ledger -- */

export function LedgerList({ conversions }: { conversions: AffiliateConversion[] }) {
  const { colors } = useTheme();
  const s = useStyles();

  if (!conversions.length) {
    return (
      <EmptyBox
        icon="receipt-outline"
        title="No credits yet"
        body="Every sale made through one of your links lands here with the amount, the date it clears, and what happened to it. Nothing is hidden from you."
      />
    );
  }

  return (
    <View style={s.tlWrap}>
      {conversions.map((c, i) => {
        const tone =
          c.status === "reversed"
            ? colors.danger
            : c.status === "pending"
              ? colors.orange
              : colors.green;
        return (
          <View key={c.id} style={s.tlRow}>
            <View style={s.tlRail}>
            <View style={[s.tlDot, { backgroundColor: alpha(tone, 0.14), borderColor: alpha(tone, 0.35) }]}>
              <AppIcon
                name={
                  c.status === "reversed"
                    ? "close-circle-outline"
                    : c.status === "pending"
                      ? "time-outline"
                      : "checkmark-circle-outline"
                }
                size={17}
                color={tone}
              />
            </View>
            {i < conversions.length - 1 ? <View style={s.tlLine} /> : null}
            </View>
            <View style={{ flex: 1, minWidth: 0, paddingBottom: i < conversions.length - 1 ? 16 : 0 }}>
              <Text style={s.rowTitle} numberOfLines={1}>
                {c.offerTitle || "Sale"}
              </Text>
              <Text style={s.rowSub} numberOfLines={2}>
                {dayLabel(c.createdAt)}
                {c.saleInr > 0 ? ` · sale ${formatInr(c.saleInr)}` : ""}
                {c.rateKind === "percent" ? ` · ${c.rateValue}%` : ""}
              </Text>
              {c.status === "pending" && c.matureAt ? (
                <Text style={[s.rowClears, { color: colors.orange }]}>
                  Clears on {dayLabel(c.matureAt)}
                </Text>
              ) : null}
              {c.status === "reversed" && c.note ? (
                <Text style={s.rowNote}>{c.note}</Text>
              ) : null}
            </View>
            <View style={s.rowRight}>
              <Text style={[s.rowAmount, { color: tone }]}>
                {c.status === "reversed" ? "−" : ""}
                {formatInr(c.commissionInr)}
              </Text>
              <Pill label={CONVERSION_LABEL[c.status]} tone={tone} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

/* --------------------------------------------------------------- payouts -- */

export function PayoutsPanel({
  partner,
  balances,
  payouts,
  onChanged,
}: {
  partner: AffiliatePartner;
  balances: AffiliateBalances;
  payouts: AffiliatePayout[];
  /** Re-read the portal after the database accepted a request or an edit. */
  onChanged: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [askOpen, setAskOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const available = Math.max(0, balances.availableInr);
  const ready = available >= MIN_PAYOUT_INR;
  const toGo = Math.max(0, MIN_PAYOUT_INR - available);

  const address =
    partner.payoutMethod === "upi"
      ? partner.payoutUpi || "No UPI ID yet"
      : [partner.payoutBankName, partner.payoutBankAcc].filter(Boolean).join(" · ") ||
        "No account yet";

  return (
    <View>
      <View style={s.payoutCard}>
        <Text style={s.payoutLabel}>Ready to draw</Text>
        <Text style={[s.payoutAmount, { color: ready ? colors.green : colors.text }]}>
          {formatInr(available)}
        </Text>
        <Meter
          pct={(available / MIN_PAYOUT_INR) * 100}
          height={8}
          color={ready ? colors.green : colors.blue}
          trackColor={colors.card2}
          style={{ marginTop: 12 }}
        />
        <Text style={s.payoutFloor}>
          {ready
            ? `Above the ${formatInr(MIN_PAYOUT_INR)} minimum — you can request this now.`
            : `${formatInr(toGo)} more clears the ${formatInr(MIN_PAYOUT_INR)} minimum. Smaller transfers cost more in fees than they carry.`}
        </Text>

        <Touchable
          style={[
            s.drawBtn,
            { backgroundColor: ready ? colors.blue : alpha(colors.blue, 0.35) },
          ]}
          onPress={() => (ready ? setAskOpen(true) : undefined)}
          disabled={!ready}
          haptics="medium"
          accessibilityLabel="Request a payout"
        >
          <Wallet size={18} color={colors.white} strokeWidth={2.2} />
          <Text style={s.drawBtnText}>Request a payout</Text>
        </Touchable>

        <Touchable
          style={s.detailsRow}
          onPress={() => setDetailsOpen(true)}
          haptics="light"
          accessibilityLabel="Change where payouts are sent"
        >
          <AppIcon
            name={partner.payoutMethod === "upi" ? "flash-outline" : "business-outline"}
            size={16}
            color={colors.muted}
          />
          <Text style={s.detailsText} numberOfLines={1}>
            {address}
          </Text>
          <Text style={s.detailsEdit}>Change</Text>
        </Touchable>
      </View>

      <View style={s.tiles}>
        <StatTile label="Holding" value={formatInr(balances.pendingInr)} tone={colors.orange} />
        <StatTile label="Paid out" value={formatInr(balances.paidInr)} tone={colors.green} />
        {balances.reversedInr > 0 ? (
          <StatTile
            label="Reversed"
            value={formatInr(balances.reversedInr)}
            tone={colors.danger}
          />
        ) : null}
      </View>

      <Text style={s.historyHead}>Payout history</Text>
      {payouts.length === 0 ? (
        <EmptyBox
          icon="wallet-outline"
          title="No payouts yet"
          body="Once you request one it appears here with the tax deducted and the amount actually transferred, so the two numbers never have to be taken on trust."
        />
      ) : (
        payouts.map((p) => {
          const tone =
            p.status === "paid"
              ? colors.green
              : p.status === "rejected"
                ? colors.danger
                : colors.blue;
          return (
            <View key={p.id} style={s.row}>
              <View style={[s.rowIcon, { backgroundColor: alpha(tone, 0.12) }]}>
                <Wallet size={17} color={tone} strokeWidth={2} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.rowTitle}>{formatInr(p.amountInr)} requested</Text>
                <Text style={s.rowSub}>
                  {dayLabel(p.requestedAt)} · {p.channel === "upi" ? "UPI" : "Bank"} ·{" "}
                  {p.address}
                </Text>
                {p.tdsInr > 0 ? (
                  <Text style={s.rowNote}>
                    TDS {formatInr(p.tdsInr)} at {p.tdsRatePct}%
                    {p.netPaidInr != null ? ` · ${formatInr(p.netPaidInr)} transferred` : ""}
                  </Text>
                ) : null}
                {p.rejectReason ? (
                  <Text style={[s.rowNote, { color: colors.danger }]}>{p.rejectReason}</Text>
                ) : null}
                {p.reference ? <Text style={s.rowNote}>Ref {p.reference}</Text> : null}
              </View>
              <View style={s.rowRight}>
                <Pill label={PAYOUT_LABEL[p.status]} tone={tone} />
              </View>
            </View>
          );
        })
      )}

      <RequestSheet
        visible={askOpen}
        available={available}
        onClose={() => setAskOpen(false)}
        onDone={() => {
          setAskOpen(false);
          onChanged();
        }}
      />
      <DetailsSheet
        visible={detailsOpen}
        partner={partner}
        onClose={() => setDetailsOpen(false)}
        onDone={() => {
          setDetailsOpen(false);
          onChanged();
        }}
      />
    </View>
  );
}

/* ---------------------------------------------------------------- sheets -- */

function RequestSheet({
  visible,
  available,
  onClose,
  onDone,
}: {
  visible: boolean;
  available: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) setAmount(String(Math.floor(available)));
  }, [visible, available]);

  const value = Number(amount.replace(/[^0-9]/g, "") || 0);
  const problem =
    value < MIN_PAYOUT_INR
      ? `The minimum is ${formatInr(MIN_PAYOUT_INR)}.`
      : value > available
        ? `You have ${formatInr(available)} cleared.`
        : null;

  async function go() {
    if (problem) return;
    setBusy(true);
    const res = await requestPayout(value);
    setBusy(false);
    if (!res.ok) {
      toastError("Could not request that", res.error);
      return;
    }
    toastSuccess("Payout requested", "The team settles requests in batches.");
    onDone();
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Request a payout">
      <Field
        label="Amount"
        hint={`You have ${formatInr(available)} cleared and drawable.`}
        value={amount}
        onChangeText={(v) => setAmount(v.replace(/[^0-9]/g, "").slice(0, 8))}
        keyboardType="number-pad"
        placeholder={String(MIN_PAYOUT_INR)}
        error={problem}
      />
      <Note icon="information-circle-outline" tone={colors.muted}>
        Tax is deducted before the transfer — 2% with a PAN on file. The exact
        amounts appear against this request once it is settled.
      </Note>
      <Touchable
        style={[
          s.drawBtn,
          { marginTop: 16, backgroundColor: problem ? alpha(colors.blue, 0.35) : colors.blue },
        ]}
        onPress={go}
        disabled={!!problem || busy}
        haptics="medium"
        accessibilityLabel="Send the payout request"
      >
        <Text style={s.drawBtnText}>{busy ? "Sending…" : "Request it"}</Text>
      </Touchable>
    </BottomSheet>
  );
}

function DetailsSheet({
  visible,
  partner,
  onClose,
  onDone,
}: {
  visible: boolean;
  partner: AffiliatePartner;
  onClose: () => void;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [method, setMethod] = useState<"upi" | "bank">(partner.payoutMethod);
  const [upi, setUpi] = useState(partner.payoutUpi ?? "");
  const [acc, setAcc] = useState(partner.payoutBankAcc ?? "");
  const [ifsc, setIfsc] = useState(partner.payoutBankIfsc ?? "");
  const [bankName, setBankName] = useState(partner.payoutBankName ?? "");
  const [beneficiary, setBeneficiary] = useState(partner.payoutBeneficiary ?? "");
  const [pan, setPan] = useState(partner.pan ?? "");
  const [gstin, setGstin] = useState(partner.gstin ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setMethod(partner.payoutMethod);
    setUpi(partner.payoutUpi ?? "");
    setAcc(partner.payoutBankAcc ?? "");
    setIfsc(partner.payoutBankIfsc ?? "");
    setBankName(partner.payoutBankName ?? "");
    setBeneficiary(partner.payoutBeneficiary ?? "");
    setPan(partner.pan ?? "");
    setGstin(partner.gstin ?? "");
  }, [visible, partner]);

  async function save() {
    setBusy(true);
    const res = await savePayoutDetails({
      method,
      upi,
      bankName,
      bankAcc: acc,
      bankIfsc: ifsc,
      beneficiary,
      pan,
      gstin,
    });
    setBusy(false);
    if (!res.ok) {
      toastError("Not saved", res.error);
      return;
    }
    toastSuccess("Saved", "Future payouts use these details.");
    onDone();
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Where payouts are sent">
      <Choice
        options={[
          { id: "upi" as const, label: "UPI", icon: "flash-outline" },
          { id: "bank" as const, label: "Bank account", icon: "business-outline" },
        ]}
        value={method}
        onChange={setMethod}
      />
      <View style={{ height: 16 }} />
      {method === "upi" ? (
        <Field
          label="UPI ID"
          value={upi}
          onChangeText={setUpi}
          placeholder="name@bank"
          autoCapitalize="none"
          keyboardType="email-address"
        />
      ) : (
        <>
          <Field
            label="Account number"
            value={acc}
            onChangeText={(v) => setAcc(v.replace(/[^0-9]/g, "").slice(0, 20))}
            keyboardType="number-pad"
          />
          <Field
            label="IFSC"
            value={ifsc}
            onChangeText={(v) =>
              setIfsc(v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11))
            }
            autoCapitalize="characters"
            maxLength={11}
            placeholder="HDFC0001234"
          />
          <Field label="Bank name" optional value={bankName} onChangeText={setBankName} />
          <Field
            label="Account holder"
            optional
            value={beneficiary}
            onChangeText={setBeneficiary}
          />
        </>
      )}
      <Field
        label="PAN"
        hint="Without one, tax is deducted at 20% instead of 2%."
        value={pan}
        onChangeText={(v) => setPan(v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10))}
        autoCapitalize="characters"
        maxLength={10}
        placeholder="ABCDE1234F"
      />
      <Field
        label="GSTIN"
        optional
        value={gstin}
        onChangeText={(v) => setGstin(v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15))}
        autoCapitalize="characters"
        maxLength={15}
      />
      <Touchable
        style={[s.drawBtn, { marginTop: 4, backgroundColor: colors.blue }]}
        onPress={save}
        disabled={busy}
        haptics="medium"
        accessibilityLabel="Save payout details"
      >
        <Check size={17} color={colors.white} strokeWidth={2.6} />
        <Text style={s.drawBtnText}>{busy ? "Saving…" : "Save"}</Text>
      </Touchable>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((c) => ({
  row: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    padding: 13,
    marginBottom: 10,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  tlWrap: {
    backgroundColor: c.card,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    padding: 14,
  },
  tlRow: { flexDirection: "row", gap: 12, alignItems: "stretch" },
  tlRail: { width: 36, alignItems: "center" },
  tlDot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  tlLine: { flex: 1, width: 2, marginVertical: 4, borderRadius: 1, backgroundColor: c.border },
  rowTitle: { color: c.text, fontSize: 14, fontWeight: "800" },
  rowSub: { color: c.muted, fontSize: 12, lineHeight: 17, marginTop: 3 },
  rowClears: { fontSize: 11.5, fontWeight: "800", marginTop: 4 },
  rowNote: { color: c.muted3, fontSize: 11.5, lineHeight: 16, marginTop: 3 },
  rowRight: { alignItems: "flex-end", gap: 6 },
  rowAmount: { fontSize: 15, fontWeight: "800" },

  payoutCard: {
    backgroundColor: c.card,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    padding: 18,
    marginBottom: 14,
  },
  payoutLabel: {
    color: c.muted,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  payoutAmount: { fontSize: 36, fontWeight: "800", letterSpacing: -1.2, marginTop: 6 },
  payoutFloor: { color: c.muted, fontSize: 12.5, lineHeight: 18, marginTop: 10 },
  drawBtn: {
    minHeight: 52,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    marginTop: 14,
  },
  drawBtnText: { color: c.white, fontSize: 15.5, fontWeight: "800" },
  detailsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    minHeight: 44,
  },
  detailsText: { flex: 1, color: c.muted, fontSize: 12.5, fontWeight: "600" },
  detailsEdit: { color: c.blue, fontSize: 12.5, fontWeight: "800" },

  tiles: { flexDirection: "row", gap: 10, marginBottom: 20 },
  historyHead: {
    color: c.text,
    fontSize: 16,
    fontWeight: "800",
    marginBottom: 10,
    letterSpacing: -0.2,
  },

}));
