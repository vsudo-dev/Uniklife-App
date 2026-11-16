/**
 * Pin a business on the map — the mobile counterpart of the web
 * BusinessLocationPicker (frontend/src/components/business/business-location-picker.tsx).
 *
 * Four ways to set the pin, because any one of them can fail in the field:
 *  · GPS ("Use my location") — expo-location, not navigator.geolocation, which
 *    does not exist in React Native
 *  · address / city search — Nominatim forward geocode
 *  · tapping or dragging the pin on the map
 *  · typing coordinates directly, for pins taken off a GPS device or a survey
 *
 * Whenever the pin moves we reverse-geocode so the address and city fields stay
 * consistent with it, which is what the directory reads for "Open now" and for
 * distance sorting.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import * as Location from "expo-location";
import {
  MapPin,
  CheckCircle2,
  Maximize2,
  X,
  Crosshair,
  Trash2,
  Search,
  ChevronDown,
  ChevronRight,
} from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import { buildPinPickerHtml } from "@/lib/businesses";
import { onColor } from "@/lib/color";
import { forwardGeocode, reverseGeocode, validCoords } from "@/lib/geocode";
import { toastError, toastInfo, toastSuccess } from "@/lib/feedback";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export type LocationValue = {
  lat: number | null;
  lng: number | null;
  address: string;
  city: string;
};

export function BusinessLocationPicker({
  value,
  onChange,
}: {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const web = useRef<WebView>(null);

  const fullWeb = useRef<WebView>(null);
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState<"gps" | "search" | null>(null);
  const [query, setQuery] = useState(value.address || value.city || "");
  const [manual, setManual] = useState(false);
  const [latDraft, setLatDraft] = useState(value.lat != null ? String(value.lat) : "");
  const [lngDraft, setLngDraft] = useState(value.lng != null ? String(value.lng) : "");

  const hasPin = validCoords(value.lat, value.lng);

  // Built once per mount; later pin changes are pushed via __setPin so the map
  // never reloads (a reload would drop the user's zoom and pan).
  const [html] = useState(() =>
    buildPinPickerHtml(
      validCoords(value.lat, value.lng)
        ? { lat: value.lat as number, lng: value.lng as number }
        : null,
      isDark ? "dark" : "standard",
    ),
  );

  // Built fresh each time full screen opens so it starts framed on the current
  // pin rather than wherever the inline map was left.
  const fullHtml = useMemo(
    () =>
      buildPinPickerHtml(
        validCoords(value.lat, value.lng)
          ? { lat: value.lat as number, lng: value.lng as number }
          : null,
        isDark ? "dark" : "standard",
      ),
    // Re-derived only when full screen is (re)opened; `full` is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [full, isDark],
  );

  useEffect(() => {
    web.current?.injectJavaScript(
      `window.__setMode && window.__setMode('${isDark ? "dark" : "standard"}'); true;`,
    );
  }, [isDark]);

  /**
   * Adopt a new pin and refresh the address/city to match it.
   *
   * Reverse geocoding is async, so two quick taps can resolve out of order and
   * leave the address describing the wrong pin. `seq` records the most recent
   * request and stale responses are dropped.
   */
  const seq = useRef(0);
  const applyPin = useCallback(
    async (lat: number, lng: number, known?: { address?: string; city?: string }) => {
      const ticket = ++seq.current;
      // Show the pin immediately; the address fills in when the lookup returns.
      onChange({
        lat,
        lng,
        address: known?.address ?? value.address,
        city: known?.city || value.city,
      });
      setLatDraft(String(lat));
      setLngDraft(String(lng));
      if (known?.address && known?.city) {
        setQuery(known.address);
        return;
      }
      const geo = await reverseGeocode(lat, lng);
      if (seq.current !== ticket) return;
      onChange({
        lat,
        lng,
        address: known?.address ?? geo.address,
        city: known?.city || geo.city || value.city,
      });
      setQuery(known?.address ?? geo.address);
    },
    [onChange, value.address, value.city],
  );

  /** Keep both map instances (inline + full screen) on the same pin. */
  const pushToMap = useCallback((lat: number, lng: number) => {
    const js = `window.__setPin && window.__setPin(${lat}, ${lng}); true;`;
    web.current?.injectJavaScript(js);
    fullWeb.current?.injectJavaScript(js);
  }, []);

  const onMapMessage = useCallback(
    (e: WebViewMessageEvent) => {
      try {
        const msg = JSON.parse(e.nativeEvent.data) as {
          type?: string;
          lat?: number;
          lng?: number;
        };
        if (msg.type === "pin" && typeof msg.lat === "number" && typeof msg.lng === "number") {
          // Mirror onto the other map instance so they never disagree.
          pushToMap(msg.lat, msg.lng);
          void applyPin(msg.lat, msg.lng);
        }
      } catch {
        /* ignore malformed bridge payloads */
      }
    },
    [applyPin, pushToMap],
  );

  async function useMyLocation() {
    setBusy("gps");
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        toastInfo(
          "Location permission needed",
          "Allow location access, or search by address below.",
        );
        return;
      }
      // Last-known returns instantly when available; the fresh fix refines it.
      const last = await Location.getLastKnownPositionAsync();
      if (last) {
        pushToMap(last.coords.latitude, last.coords.longitude);
        await applyPin(last.coords.latitude, last.coords.longitude);
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      pushToMap(pos.coords.latitude, pos.coords.longitude);
      await applyPin(pos.coords.latitude, pos.coords.longitude);
      toastSuccess("Location set", "Drag the pin to fine-tune it.");
    } catch {
      toastError(
        "Could not get your location",
        "Search by address or city instead, or type coordinates.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function searchAddress() {
    const q = query.trim();
    if (!q) return toastInfo("Enter an address", "Type an address or city to search.");
    setBusy("search");
    try {
      const hit = await forwardGeocode(q);
      if (!hit) {
        toastError("No match found", "Try a broader search, or place the pin by hand.");
        return;
      }
      pushToMap(hit.lat, hit.lng);
      await applyPin(hit.lat, hit.lng, { address: hit.address, city: hit.city });
    } finally {
      setBusy(null);
    }
  }

  function applyManual() {
    const lat = Number(latDraft);
    const lng = Number(lngDraft);
    if (!validCoords(lat, lng)) {
      return toastError(
        "Coordinates look wrong",
        "Latitude is -90 to 90 and longitude -180 to 180.",
      );
    }
    pushToMap(lat, lng);
    void applyPin(lat, lng);
  }

  function clearPin() {
    onChange({ lat: null, lng: null, address: value.address, city: value.city });
    setLatDraft("");
    setLngDraft("");
    toastInfo("Pin removed", "This business will not appear on the directory map.");
  }

  return (
    <View style={s.wrap}>
      <View style={s.head}>
        <MapPin size={15} color={colors.blue} strokeWidth={2} />
        <Text style={s.title}>Map location</Text>
        {hasPin ? (
          <View style={s.pinnedPill}>
            <CheckCircle2 size={11} color={colors.green} strokeWidth={2.2} />
            <Text style={s.pinnedText}>Pinned</Text>
          </View>
        ) : (
          <View style={[s.pinnedPill, { backgroundColor: colors.softOrange }]}>
            <Text style={[s.pinnedText, { color: colors.orange }]}>Not pinned</Text>
          </View>
        )}
      </View>
      <Text style={s.hint}>
        {hasPin
          ? "Tap the map or drag the pin to adjust. Buyers use this for distance and directions."
          : "Without a pin this business is missing from the directory map and from “near me” results."}
      </Text>

      {/* Map */}
      <View style={s.mapBox}>
        <WebView
          ref={web}
          originWhitelist={["*"]}
          source={{ html }}
          style={s.map}
          scrollEnabled={false}
          nestedScrollEnabled
          onMessage={onMapMessage}
        />
        {/*
          The inline map sits inside the workspace's vertical ScrollView, which
          competes with the map for drag gestures on Android — fine for a quick
          tap, unreliable for dragging the pin a few metres. Full screen removes
          the competing scroll entirely.
        */}
        <Touchable
          style={s.expandBtn}
          onPress={() => setFull(true)}
          haptics="selection"
          scaleTo={0.9}
          accessibilityLabel="Open full screen map to place the pin"
        >
          <Maximize2 size={14} color={colors.text} strokeWidth={2} />
          <Text style={s.expandText}>Full screen</Text>
        </Touchable>
      </View>

      <Modal
        visible={full}
        animationType="slide"
        onRequestClose={() => setFull(false)}
        statusBarTranslucent
        navigationBarTranslucent
      >
        <View style={s.fullRoot}>
          <WebView
            ref={fullWeb}
            originWhitelist={["*"]}
            source={{ html: fullHtml }}
            style={s.map}
            scrollEnabled={false}
            onMessage={onMapMessage}
          />
          <View style={[s.fullBar, { paddingTop: insets.top + 8 }]}>
            <Touchable
              style={s.fullClose}
              onPress={() => setFull(false)}
              scaleTo={0.88}
              accessibilityLabel="Close full screen map"
            >
              <X size={22} color={colors.text} strokeWidth={2.4} />
            </Touchable>
            <Text style={s.fullTitle} numberOfLines={1}>
              {hasPin ? "Drag the pin to adjust" : "Tap to place the pin"}
            </Text>
          </View>
          <View style={[s.fullFoot, { marginBottom: kb, paddingBottom: kb > 0 ? 14 : Math.max(insets.bottom, 14) }]}>
            <Text style={s.fullAddr} numberOfLines={2}>
              {value.address || "No address yet"}
            </Text>
            <Touchable
              style={s.fullDone}
              onPress={() => setFull(false)}
              haptics="success"
              scaleTo={0.96}
              accessibilityLabel="Done placing pin"
            >
              <Text style={s.fullDoneText}>Done</Text>
            </Touchable>
          </View>
        </View>
      </Modal>

      {/* GPS + search */}
      <View style={s.row}>
        <Touchable
          style={[s.gpsBtn, busy === "gps" && { opacity: 0.6 }]}
          onPress={useMyLocation}
          disabled={busy !== null}
          haptics="medium"
          scaleTo={0.96}
          accessibilityLabel="Use my current location"
        >
          {busy === "gps" ? (
            <ActivityIndicator size="small" color={colors.blue} />
          ) : (
            <Crosshair size={15} color={colors.blue} strokeWidth={2} />
          )}
          <Text style={s.gpsText}>Use my location</Text>
        </Touchable>
        {hasPin ? (
          <Touchable
            style={s.clearBtn}
            onPress={clearPin}
            haptics="warning"
            scaleTo={0.94}
            accessibilityLabel="Remove map pin"
          >
            <Trash2 size={14} color={colors.danger} strokeWidth={2} />
          </Touchable>
        ) : null}
      </View>

      <View style={s.searchRow}>
        <Search size={15} color={colors.muted3} strokeWidth={2} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search address, area or city"
          placeholderTextColor={colors.muted3}
          style={s.searchInput}
          returnKeyType="search"
          onSubmitEditing={searchAddress}
        />
        <Touchable
          onPress={searchAddress}
          disabled={busy !== null}
          hitSlop={8}
          scaleTo={0.9}
          accessibilityLabel="Search for this address"
        >
          {busy === "search" ? (
            <ActivityIndicator size="small" color={colors.blue} />
          ) : (
            <Text style={s.searchGo}>Find</Text>
          )}
        </Touchable>
      </View>

      {/* Manual coordinates — for pins read off a GPS device or a survey. */}
      <Touchable
        onPress={() => setManual((v) => !v)}
        scaleTo={1}
        dimTo={0.6}
        hitSlop={8}
        haptics="selection"
        selected={manual}
        accessibilityLabel="Enter coordinates manually"
        style={s.manualToggle}
      >
        {manual ? (
          <ChevronDown size={13} color={colors.muted} strokeWidth={2.4} />
        ) : (
          <ChevronRight size={13} color={colors.muted} strokeWidth={2.4} />
        )}
        <Text style={s.manualToggleText}>Enter coordinates manually</Text>
      </Touchable>

      {manual ? (
        <View style={s.manualRow}>
          <View style={s.manualField}>
            <Text style={s.manualLabel}>Latitude</Text>
            <TextInput
              value={latDraft}
              onChangeText={setLatDraft}
              placeholder="19.07609"
              placeholderTextColor={colors.muted3}
              keyboardType="numbers-and-punctuation"
              style={s.manualInput}
            />
          </View>
          <View style={s.manualField}>
            <Text style={s.manualLabel}>Longitude</Text>
            <TextInput
              value={lngDraft}
              onChangeText={setLngDraft}
              placeholder="72.87742"
              placeholderTextColor={colors.muted3}
              keyboardType="numbers-and-punctuation"
              style={s.manualInput}
            />
          </View>
          <Touchable
            style={s.manualApply}
            onPress={applyManual}
            scaleTo={0.94}
            accessibilityLabel="Apply coordinates"
          >
            <Text style={s.manualApplyText}>Set</Text>
          </Touchable>
        </View>
      ) : null}

      {hasPin ? (
        <Text style={s.coords}>
          {(value.lat as number).toFixed(5)}, {(value.lng as number).toFixed(5)}
        </Text>
      ) : null}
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
  pinnedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.softMint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  pinnedText: { color: c.green, fontSize: 11, fontWeight: "800" },
  hint: { color: c.muted, fontSize: 12, lineHeight: 17 },
  mapBox: {
    height: 220,
    borderRadius: 14,
    borderCurve: "continuous",
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card2,
  },
  map: { flex: 1, backgroundColor: "transparent" },
  expandBtn: {
    position: "absolute",
    right: 8,
    top: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    minHeight: 30,
    borderRadius: 999,
    backgroundColor: c.chrome,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  expandText: { color: c.text, fontSize: 12, fontWeight: "800" },
  fullRoot: { flex: 1, backgroundColor: c.bg },
  fullBar: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: c.chrome,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  fullClose: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.card2,
  },
  fullTitle: { flex: 1, color: c.text, fontSize: 14, fontWeight: "800" },
  fullFoot: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 14,
    backgroundColor: c.chrome,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  fullAddr: { color: c.muted, fontSize: 12, lineHeight: 18 },
  fullDone: {
    height: 48,
    borderRadius: 14,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.blue,
  },
  fullDoneText: { color: onColor(c.blue), fontSize: 14, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  gpsBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    height: 42,
    borderRadius: 12,
    borderCurve: "continuous",
    backgroundColor: c.blueSoft,
  },
  gpsText: { color: c.blue, fontSize: 14, fontWeight: "800" },
  clearBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.softRed,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderCurve: "continuous",
    backgroundColor: c.inputBg,
  },
  searchInput: { flex: 1, color: c.text, fontSize: 14, padding: 0 },
  searchGo: { color: c.blue, fontSize: 14, fontWeight: "800" },
  manualToggle: { flexDirection: "row", alignItems: "center", gap: 5 },
  manualToggleText: { color: c.muted, fontSize: 12, fontWeight: "700" },
  manualRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  manualField: { flex: 1, gap: 4 },
  manualLabel: { color: c.muted, fontSize: 11, fontWeight: "800" },
  manualInput: {
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderCurve: "continuous",
    backgroundColor: c.inputBg,
    color: c.text,
    fontSize: 14,
  },
  manualApply: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  manualApplyText: { color: c.text, fontSize: 12, fontWeight: "800" },
  coords: {
    color: c.muted3,
    fontSize: 11,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
}));
