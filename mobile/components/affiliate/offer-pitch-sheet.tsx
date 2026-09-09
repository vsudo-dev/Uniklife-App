/**
 * Asking to promote one offer.
 *
 * Separate from joining the programme: being a partner says we trust you with a
 * link, an enrolment says we trust you with *this* offer — a cohort with fifty
 * seats cannot be sold by everyone at once. Offers that do not require an
 * application come back approved immediately, so this sheet never opens for
 * them; the card shows a one-tap "Activate" instead.
 */
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { BigButton, BottomSheet, Field, Note } from "@/components/affiliate/kit";
import { applyToOffer, commissionLabel, type OfferWithStanding } from "@/lib/affiliates";
import { toastError, toastSuccess } from "@/lib/feedback";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export function OfferPitchSheet({
  offer,
  onClose,
  onApplied,
}: {
  /** Null closes the sheet. The offer is also the sheet's identity. */
  offer: OfferWithStanding | null;
  onClose: () => void;
  onApplied: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [pitch, setPitch] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (offer) {
      setPitch("");
      setBusy(false);
    }
  }, [offer]);

  async function go() {
    if (!offer) return;
    setBusy(true);
    const res = await applyToOffer(offer.slug, pitch);
    setBusy(false);
    if (!res.ok) {
      toastError("Not sent", res.error);
      return;
    }
    toastSuccess(
      offer.requiresApplication ? "Request sent" : "Activated",
      offer.requiresApplication
        ? "The team will decide and you will see it here."
        : "Your link is ready on the card.",
    );
    onApplied();
  }

  return (
    <BottomSheet
      visible={!!offer}
      onClose={onClose}
      title={offer?.requiresApplication ? "Ask to promote this" : "Activate this offer"}
    >
      {offer ? (
        <>
          <Text style={s.title}>{offer.title}</Text>
          <Text style={s.rate}>You keep {commissionLabel(offer)}</Text>
          {offer.eligibilityNote ? (
            <>
              <View style={{ height: 12 }} />
              <Note icon="information-circle-outline" tone={colors.orange}>
                {offer.eligibilityNote}
              </Note>
            </>
          ) : null}
          <View style={{ height: 16 }} />
          {offer.requiresApplication ? (
            <Field
              label="How will you sell it?"
              optional
              hint="A line or two. This is what the team reads."
              value={pitch}
              onChangeText={setPitch}
              placeholder="I'll run it past my WhatsApp group of shop owners first…"
              multiline
              maxLength={400}
            />
          ) : (
            <Note icon="flash-outline" tone={colors.green}>
              This one is open to every partner. Activate it and your tracked link
              appears on the card straight away.
            </Note>
          )}
          <View style={{ height: 16 }} />
          <BigButton
            label={offer.requiresApplication ? "Send it" : "Activate"}
            onPress={go}
            busy={busy}
          />
          <View style={{ height: 8 }} />
        </>
      ) : null}
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((c) => ({
  title: { color: c.text, fontSize: 17, fontWeight: "800", letterSpacing: -0.3 },
  rate: { color: c.muted, fontSize: 13, marginTop: 4, fontWeight: "600" },
}));
