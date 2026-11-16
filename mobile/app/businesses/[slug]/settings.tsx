/**
 * Business settings — the whole of what an owner can change.
 *
 * The Business Workspace was removed on both clients: it was a second app
 * inside the app, with its own chrome and a dashboard of things that no longer
 * exist. What an owner actually needs is two jobs, and this screen is exactly
 * those two:
 *
 *   1. The business's own details — what the directory shows.
 *   2. The catalogue — what they sell, as a name and photographs.
 *
 * Nothing else. No analytics (members do not measure themselves here), no
 * quoting, no enquiry inbox, no leads. Mirrors web
 * `frontend/src/components/business-profiles/business-settings.tsx`.
 */
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { Image } from "expo-image";
import { Touchable } from "@/components/ui/press";
import {
  Image as ImageIcon,
  Plus,
  Trash2,
  X,
  Camera,
} from "@/components/ui/app-icon";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import {
  resolveMyBusiness,
  updateMyBusiness,
  canEditBusiness,
  type MyBusiness,
} from "@/lib/business-profiles";
import {
  createCategory,
  deleteCategory,
  deleteItem,
  fetchCatalogue,
  groupCatalogue,
  MAX_IMAGES_PER_ITEM,
  MAX_ITEMS_PER_CATEGORY,
  renameCategory,
  saveItem,
  type CatalogueCategory,
  type CatalogueItem,
} from "@/lib/catalogue";
import { pickCropUpload } from "@/lib/image-upload";
import { invalidate, key } from "@/lib/query-cache";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { haptic } from "@/lib/haptics";
import { confirm, toastError, toastSuccess } from "@/lib/feedback";

type Tab = "details" | "catalogue";

export default function BusinessSettingsScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;

  const [tab, setTab] = useState<Tab>("details");
  const [business, setBusiness] = useState<MyBusiness | null>(null);
  const [loading, setLoading] = useState(true);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top);

  /**
   * Resolved through the caller's OWN businesses, not a public lookup.
   *
   * Opening someone else's settings link then says "this is not one of your
   * businesses" instead of rendering a form that fails on save. RLS would
   * refuse the write regardless — but finding that out at save time is a worse
   * way to learn it.
   */
  useEffect(() => {
    let alive = true;
    void (async () => {
      setLoading(true);
      const b = await resolveMyBusiness(String(slug ?? ""), myId);
      if (!alive) return;
      setBusiness(b);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [slug, myId]);

  if (loading) {
    return (
      <View style={s.page}>
        <View style={[s.center, { flex: 1, paddingTop: H }]}>
          <ActivityIndicator color={colors.blue} size="large" />
        </View>
        <GlassHeader title="Business settings" back />
      </View>
    );
  }

  if (!business || !canEditBusiness(business.role)) {
    return (
      <View style={s.page}>
        <View style={[s.center, { flex: 1, padding: 24, paddingTop: H }]}>
          <Text style={s.missing}>
            {business ? "You can't edit this business" : "This is not one of your businesses"}
          </Text>
          <Touchable onPress={() => router.replace("/businesses")} style={s.primaryBtn}>
            <Text style={s.primaryBtnText}>Your businesses</Text>
          </Touchable>
        </View>
        <GlassHeader title="Business settings" back />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={s.page}
      behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: H + 12, paddingBottom: 48 + insets.bottom }}
      >
        <View style={s.segWrap}>
          {(["details", "catalogue"] as Tab[]).map((id) => (
            <Touchable
              key={id}
              onPress={() => setTab(id)}
              style={[s.segBtn, tab === id && s.segBtnOn]}
              scaleTo={0.97}
              haptics="selection"
              selected={tab === id}
              accessibilityRole="tab"
              accessibilityLabel={id === "details" ? "Business details" : "Catalogue"}
            >
              <Text style={[s.segText, tab === id && s.segTextOn]}>
                {id === "details" ? "Details" : "Catalogue"}
              </Text>
            </Touchable>
          ))}
        </View>

        {tab === "details" ? (
          <DetailsForm business={business} onSaved={setBusiness} />
        ) : (
          <CataloguePanel businessId={business.id} />
        )}
      </Animated.ScrollView>

      <GlassHeader title={business.name} subtitle="Business settings" back scrollY={scrollY} />
    </KeyboardAvoidingView>
  );
}

/* ── Details ─────────────────────────────────────────────────────────────── */

function DetailsForm({
  business,
  onSaved,
}: {
  business: MyBusiness;
  onSaved: (b: MyBusiness) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const [name, setName] = useState(business.name ?? "");
  const [category, setCategory] = useState(business.category ?? "");
  const [address, setAddress] = useState(business.address ?? "");
  const [city, setCity] = useState(business.city ?? "");
  const [phone, setPhone] = useState(business.phone ?? "");
  const [email, setEmail] = useState(business.email ?? "");
  const [blurb, setBlurb] = useState(business.blurb ?? "");
  const [logoUrl, setLogoUrl] = useState(business.logoUrl ?? "");
  const [coverUrl, setCoverUrl] = useState(business.coverUrl ?? "");
  const [published, setPublished] = useState(business.published !== false);
  const [uploading, setUploading] = useState<"logo" | "cover" | null>(null);
  const [saving, setSaving] = useState(false);

  /**
   * A picture is saved the moment it lands, not when the form is submitted.
   *
   * The logo used to ride along with the rest of the form on Save, on the
   * reasoning that picking one and walking away should change nothing. In
   * practice it read as data loss: the image appears, you leave — because it
   * looks done — and it is gone on the next load. Every other image in the app
   * writes immediately, so this was the odd one out. The text fields still wait
   * for Save, which is what a form is for; a picture is not really a form field.
   */
  async function pickImage(which: "logo" | "cover") {
    if (uploading) return;
    haptic("selection");
    setUploading(which);
    const res = await pickCropUpload(which === "logo" ? "business_logo" : "business_cover");
    if (res.canceled) return setUploading(null);
    if (res.error || !res.url) {
      setUploading(null);
      return toastError("Couldn't upload", res.error);
    }
    const url = res.url;
    if (which === "logo") setLogoUrl(url);
    else setCoverUrl(url);

    const saved = await updateMyBusiness(
      business.id,
      which === "logo" ? { logoUrl: url } : { coverUrl: url },
    );
    setUploading(null);
    if (saved.error) {
      // Put the old value back rather than leaving the screen showing a
      // picture the database does not have.
      if (which === "logo") setLogoUrl(business.logoUrl ?? "");
      else setCoverUrl(business.coverUrl ?? "");
      return toastError("Could not save", saved.error);
    }
    invalidate("business");
    invalidate("directory");
    onSaved({ ...business, ...(which === "logo" ? { logoUrl: url } : { coverUrl: url }) });
    haptic("success");
    toastSuccess(which === "logo" ? "Logo saved" : "Cover saved");
  }

  const dirty =
    name !== (business.name ?? "") ||
    category !== (business.category ?? "") ||
    address !== (business.address ?? "") ||
    city !== (business.city ?? "") ||
    phone !== (business.phone ?? "") ||
    email !== (business.email ?? "") ||
    blurb !== (business.blurb ?? "") ||
    published !== (business.published !== false);

  async function save() {
    if (!name.trim()) return toastError("A business needs a name");
    setSaving(true);
    const patch = {
      name: name.trim(),
      category: category.trim(),
      address: address.trim(),
      city: city.trim(),
      phone: phone.trim(),
      email: email.trim(),
      blurb: blurb.trim(),
      published,
    };
    const res = await updateMyBusiness(business.id, patch);
    setSaving(false);
    if (res.error) return toastError("Could not save", res.error);
    // The directory, the public page and the switcher all read cached rows.
    invalidate("business");
    invalidate("directory");
    onSaved({ ...business, ...patch });
    haptic("success");
    toastSuccess("Saved");
  }

  return (
    <View style={s.form}>
      {/* Cover first, then the logo — the order they stack on the page. */}
      <Touchable
        onPress={() => void pickImage("cover")}
        disabled={uploading !== null}
        style={s.cover}
        accessibilityRole="button"
        accessibilityLabel="Change business cover"
      >
        {coverUrl ? (
          <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <View style={s.coverEmpty}>
            <ImageIcon size={20} color={colors.muted3} strokeWidth={1.8} />
            <Text style={s.coverEmptyText}>Add a cover · wide banner</Text>
          </View>
        )}
        <View style={s.coverBadge}>
          {uploading === "cover" ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Camera size={13} color="#fff" strokeWidth={2.4} />
          )}
        </View>
      </Touchable>

      <View style={s.logoRow}>
        <Touchable
          onPress={() => void pickImage("logo")}
          disabled={uploading !== null}
          style={s.logo}
          accessibilityRole="button"
          accessibilityLabel="Change business logo"
        >
          {logoUrl ? (
            <Image source={{ uri: logoUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <ImageIcon size={22} color={colors.muted3} strokeWidth={1.8} />
          )}
          <View style={s.logoBadge}>
            {uploading === "logo" ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Camera size={13} color="#fff" strokeWidth={2.4} />
            )}
          </View>
        </Touchable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.logoLabel}>Logo</Text>
          <Text style={s.logoHint}>Square works best. Tap to {logoUrl ? "replace" : "add"}.</Text>
          {logoUrl ? (
            <Touchable
              onPress={() => {
                setLogoUrl("");
                void updateMyBusiness(business.id, { logoUrl: "" }).then(() => {
                  invalidate("business");
                  onSaved({ ...business, logoUrl: "" });
                });
              }}
              hitSlop={8}
              style={s.removeLink}
            >
              <Text style={s.removeLinkText}>Remove</Text>
            </Touchable>
          ) : null}
        </View>
      </View>

      <Field label="Business name" value={name} onChangeText={setName} placeholder="e.g. Nair Packaging Co." />
      <Field label="Category" value={category} onChangeText={setCategory} placeholder="What you do, in a few words" />
      <Field label="Address" value={address} onChangeText={setAddress} placeholder="Street, area" />
      <Field label="City" value={city} onChangeText={setCity} placeholder="Mumbai" />
      <Field label="Phone" value={phone} onChangeText={setPhone} placeholder="+91 …" keyboardType="phone-pad" />
      <Field label="Email" value={email} onChangeText={setEmail} placeholder="hello@yourbrand.com" autoCapitalize="none" />
      <Field label="About" value={blurb} onChangeText={setBlurb} placeholder="One or two lines" multiline />

      <View style={s.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.switchLabel}>Show in the directory</Text>
          <Text style={s.switchHint}>Turn off to hide your page from everyone</Text>
        </View>
        <Switch value={published} onValueChange={setPublished} trackColor={{ true: colors.blue }} />
      </View>

      <Touchable
        onPress={() => void save()}
        disabled={!dirty || saving}
        style={[s.primaryBtn, (!dirty || saving) && { opacity: 0.5 }]}
        scaleTo={0.98}
        haptics="medium"
        accessibilityLabel="Save business details"
      >
        {saving ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={s.primaryBtnText}>{dirty ? "Save changes" : "Saved"}</Text>
        )}
      </Touchable>
    </View>
  );
}

/* ── Catalogue ───────────────────────────────────────────────────────────── */

function CataloguePanel({ businessId }: { businessId: string }) {
  const { colors } = useTheme();
  const s = useStyles();
  const { width } = useWindowDimensions();

  const [categories, setCategories] = useState<CatalogueCategory[]>([]);
  const [items, setItems] = useState<CatalogueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<CatalogueItem | "new" | null>(null);
  const [naming, setNaming] = useState<{ id: string | null; value: string } | null>(null);

  const load = useCallback(async () => {
    const c = await fetchCatalogue(businessId);
    setCategories(c.categories);
    setItems(c.items);
    setLoading(false);
    // The public page reads the same catalogue through the cache.
    invalidate(key("catalogue", businessId));
  }, [businessId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function commitName(id: string | null, name: string) {
    const clean = name.trim();
    setNaming(null);
    if (!clean) return;
    const res = id
      ? await renameCategory(id, clean)
      : await createCategory(businessId, clean, categories.length);
    if (res.error) return toastError("Could not save the section", res.error);
    void load();
  }

  if (loading) return <ActivityIndicator color={colors.blue} style={{ marginTop: 28 }} />;

  const groups = groupCatalogue(categories, items);
  const tileW = Math.floor((width - 32 - 10) / 2);

  return (
    <View style={s.form}>
      <Text style={s.capsNote}>
        A name and up to {MAX_IMAGES_PER_ITEM} photos per item, {MAX_ITEMS_PER_CATEGORY} items to a
        section.
      </Text>

      <View style={s.actionRow}>
        <Touchable
          onPress={() => setNaming({ id: null, value: "" })}
          style={s.ghostBtn}
          scaleTo={0.97}
        >
          <Plus size={14} color={colors.text} strokeWidth={2.4} />
          <Text style={s.ghostBtnText}>Section</Text>
        </Touchable>
        <Touchable onPress={() => setEditing("new")} style={s.smallPrimary} scaleTo={0.97} haptics="medium">
          <Plus size={14} color="#fff" strokeWidth={2.4} />
          <Text style={s.smallPrimaryText}>Item</Text>
        </Touchable>
      </View>

      {items.length === 0 && categories.length === 0 ? (
        <View style={s.emptyCard}>
          <ImageIcon size={26} color={colors.muted3} strokeWidth={1.8} />
          <Text style={s.emptyTitle}>Your catalogue is empty</Text>
          <Text style={s.emptyCopy}>
            Add what you sell — a name and a photo is enough. Group them into sections if you have
            a lot.
          </Text>
        </View>
      ) : (
        groups.map((g) => (
          <View key={g.category?.id ?? "loose"} style={s.section}>
            <View style={s.sectionHead}>
              <Text style={s.sectionTitle}>
                {g.category?.name ?? "Everything else"}
                <Text style={s.sectionCount}>
                  {"  "}
                  {g.items.length}/{MAX_ITEMS_PER_CATEGORY}
                </Text>
              </Text>
              {g.category ? (
                <View style={s.sectionActions}>
                  <Touchable
                    hitSlop={8}
                    onPress={() =>
                      setNaming({ id: g.category!.id, value: g.category!.name })
                    }
                  >
                    <Text style={s.link}>Rename</Text>
                  </Touchable>
                  <Touchable
                    hitSlop={8}
                    onPress={async () => {
                      /* Says what actually happens: the items survive. */
                      const ok = await confirm({
                        title: `Delete "${g.category!.name}"?`,
                        message: "Its items stay, without a section.",
                        confirmLabel: "Delete section",
                        tone: "danger",
                      });
                      if (!ok) return;
                      await deleteCategory(g.category!.id);
                      void load();
                    }}
                    accessibilityLabel={`Delete section ${g.category.name}`}
                  >
                    <Trash2 size={15} color={colors.danger} strokeWidth={2} />
                  </Touchable>
                </View>
              ) : null}
            </View>

            <View style={s.grid}>
              {g.items.map((it) => (
                <Touchable
                  key={it.id}
                  onPress={() => setEditing(it)}
                  scaleTo={0.97}
                  style={[s.tile, { width: tileW }]}
                  accessibilityLabel={`Edit ${it.name}`}
                >
                  <View style={[s.tilePhoto, { height: tileW }]}>
                    {it.images[0] ? (
                      <Image
                        source={{ uri: it.images[0] }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                      />
                    ) : (
                      <ImageIcon size={20} color={colors.muted3} strokeWidth={1.8} />
                    )}
                  </View>
                  <Text style={s.tileName} numberOfLines={1}>
                    {it.name}
                  </Text>
                </Touchable>
              ))}
            </View>
          </View>
        ))
      )}

      <SectionNameModal
        state={naming}
        onCancel={() => setNaming(null)}
        onSubmit={(v) => void commitName(naming?.id ?? null, v)}
      />

      {editing ? (
        <ItemEditor
          businessId={businessId}
          categories={categories}
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      ) : null}
    </View>
  );
}

/* ── Item editor ─────────────────────────────────────────────────────────── */

/** Name or rename a section — one field, so it is a modal rather than a screen. */
function SectionNameModal({
  state,
  onCancel,
  onSubmit,
}: {
  state: { id: string | null; value: string } | null;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [value, setValue] = useState("");

  // Seeded per opening: the same modal serves "new" and "rename".
  useEffect(() => {
    if (state) setValue(state.value);
  }, [state]);

  return (
    <Modal
      visible={!!state}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Pressable style={s.modalScrim} onPress={onCancel}>
        <View style={s.modalCard} onStartShouldSetResponder={() => true}>
          <Text style={s.editorTitle}>
            {state?.id ? "Rename section" : "New section"}
          </Text>
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder="e.g. Sarees, Snacks, Services"
            placeholderTextColor={colors.muted3}
            style={s.input}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => onSubmit(value)}
          />
          <View style={s.editorActions}>
            <Touchable onPress={onCancel} style={s.dangerBtn} scaleTo={0.97}>
              <Text style={s.ghostBtnText}>Cancel</Text>
            </Touchable>
            <Touchable
              onPress={() => onSubmit(value)}
              disabled={!value.trim()}
              style={[s.primaryBtn, { flex: 1, marginTop: 0 }, !value.trim() && { opacity: 0.5 }]}
              scaleTo={0.98}
              haptics="medium"
            >
              <Text style={s.primaryBtnText}>{state?.id ? "Rename" : "Add"}</Text>
            </Touchable>
          </View>
        </View>
      </Pressable>
    </Modal>
  );
}

function ItemEditor({
  businessId,
  categories,
  item,
  onClose,
  onSaved,
}: {
  businessId: string;
  categories: CatalogueCategory[];
  item: CatalogueItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const [name, setName] = useState(item?.name ?? "");
  const [images, setImages] = useState<string[]>(item?.images ?? []);
  const [categoryId, setCategoryId] = useState<string | null>(
    item?.categoryId ?? categories[0]?.id ?? null,
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const full = images.length >= MAX_IMAGES_PER_ITEM;

  async function addPhoto() {
    if (uploading || full) return;
    haptic("selection");
    setUploading(true);
    const res = await pickCropUpload("catalogue_item");
    setUploading(false);
    if (res.canceled) return;
    if (res.error || !res.url) return toastError("Couldn't upload", res.error);
    setImages((p) => [...p, res.url!].slice(0, MAX_IMAGES_PER_ITEM));
  }

  async function submit() {
    if (!name.trim()) return toastError("Give the item a name");
    setSaving(true);
    const res = await saveItem({
      id: item?.id,
      businessId,
      categoryId,
      name,
      images,
      position: item?.position ?? 0,
    });
    setSaving(false);
    if (res.error) return toastError("Could not save", res.error);
    haptic("success");
    onSaved();
  }

  async function remove() {
    if (!item) return;
    const ok = await confirm({
      title: `Delete "${item.name}"?`,
      message: "This removes it from your catalogue.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    await deleteItem(item.id);
    onSaved();
  }

  return (
    <View style={s.editorCard}>
      <View style={s.editorHead}>
        <Text style={s.editorTitle}>{item ? "Edit item" : "New item"}</Text>
        <Touchable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
          <X size={18} color={colors.muted} strokeWidth={2.2} />
        </Touchable>
      </View>

      <Field label="Name" value={name} onChangeText={setName} placeholder="What is it called?" />

      {categories.length > 0 ? (
        <View style={s.field}>
          <Text style={s.label}>Section</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={s.chipRow}>
              <Touchable
                onPress={() => setCategoryId(null)}
                style={[s.chip, categoryId === null && s.chipOn]}
                selected={categoryId === null}
              >
                <Text style={[s.chipText, categoryId === null && s.chipTextOn]}>None</Text>
              </Touchable>
              {categories.map((c) => (
                <Touchable
                  key={c.id}
                  onPress={() => setCategoryId(c.id)}
                  style={[s.chip, categoryId === c.id && s.chipOn]}
                  selected={categoryId === c.id}
                >
                  <Text style={[s.chipText, categoryId === c.id && s.chipTextOn]}>{c.name}</Text>
                </Touchable>
              ))}
            </View>
          </ScrollView>
        </View>
      ) : null}

      <View style={s.field}>
        <Text style={s.label}>
          Photos <Text style={s.labelHint}>{images.length}/{MAX_IMAGES_PER_ITEM}</Text>
        </Text>
        <View style={s.photoRow}>
          {images.map((uri, i) => (
            <View key={`${uri}-${i}`} style={s.photoThumb}>
              <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              <Touchable
                onPress={() => setImages((p) => p.filter((_, k) => k !== i))}
                style={s.photoRemove}
                hitSlop={6}
                accessibilityLabel="Remove photo"
              >
                <X size={11} color="#fff" strokeWidth={2.6} />
              </Touchable>
            </View>
          ))}
          {!full ? (
            <Touchable
              onPress={addPhoto}
              disabled={uploading}
              style={s.photoAdd}
              accessibilityLabel="Add photo"
            >
              {uploading ? (
                <ActivityIndicator color={colors.blue} size="small" />
              ) : (
                <Plus size={18} color={colors.muted} strokeWidth={2.4} />
              )}
            </Touchable>
          ) : null}
        </View>
      </View>

      <View style={s.editorActions}>
        {item ? (
          <Touchable onPress={() => void remove()} style={s.dangerBtn} scaleTo={0.97}>
            <Trash2 size={14} color={colors.danger} strokeWidth={2} />
            <Text style={s.dangerBtnText}>Delete</Text>
          </Touchable>
        ) : null}
        <Touchable
          onPress={() => void submit()}
          disabled={saving}
          style={[s.primaryBtn, { flex: 1 }, saving && { opacity: 0.6 }]}
          scaleTo={0.98}
          haptics="medium"
        >
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryBtnText}>Save item</Text>}
        </Touchable>
      </View>
    </View>
  );
}

/* ── Shared field ────────────────────────────────────────────────────────── */

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: "default" | "phone-pad";
  autoCapitalize?: "none" | "sentences";
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted3}
        style={[s.input, multiline && s.inputMulti]}
        multiline={multiline}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        textAlignVertical={multiline ? "top" : "center"}
      />
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  center: { alignItems: "center" as const, justifyContent: "center" as const, gap: 14 },
  missing: { fontSize: 15, fontWeight: "700" as const, color: c.text, textAlign: "center" as const },

  segWrap: {
    flexDirection: "row" as const,
    gap: 4,
    marginHorizontal: 16,
    padding: 3,
    borderRadius: 999,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    borderCurve: "continuous" as const,
    alignItems: "center" as const,
  },
  segBtnOn: { backgroundColor: c.blue },
  segText: { fontSize: 13, fontWeight: "800" as const, color: c.muted },
  segTextOn: { color: "#fff" },

  form: { padding: 16, gap: 14 },

  cover: {
    width: "100%" as const,
    aspectRatio: 3, // matches the business_cover preset (1500×500)
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
  },
  coverEmpty: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
  },
  coverEmptyText: { color: c.muted3, fontSize: 12, fontWeight: "600" as const },
  coverBadge: {
    position: "absolute" as const,
    right: 8,
    bottom: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  logoRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 14 },
  logo: {
    width: 76,
    height: 76,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    overflow: "hidden" as const,
  },
  logoBadge: {
    position: "absolute" as const,
    right: 4,
    bottom: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  logoLabel: { fontSize: 14, fontWeight: "800" as const, color: c.text },
  logoHint: { marginTop: 2, fontSize: 12, fontWeight: "500" as const, color: c.muted },
  removeLink: { marginTop: 6, alignSelf: "flex-start" as const },
  removeLinkText: { fontSize: 12, fontWeight: "700" as const, color: c.danger },

  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: "700" as const, color: c.muted },
  labelHint: { fontWeight: "600" as const, color: c.muted3 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.text,
  },
  inputMulti: { minHeight: 88, paddingTop: 12 },

  switchRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  switchLabel: { fontSize: 14, fontWeight: "800" as const, color: c.text },
  switchHint: { marginTop: 2, fontSize: 12, fontWeight: "500" as const, color: c.muted },

  primaryBtn: {
    marginTop: 4,
    backgroundColor: c.blue,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    paddingVertical: 15,
    minHeight: 50,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  primaryBtnText: { color: "#fff", fontSize: 14, fontWeight: "800" as const },

  capsNote: { fontSize: 12.5, fontWeight: "500" as const, color: c.muted, lineHeight: 18 },
  actionRow: { flexDirection: "row" as const, gap: 8 },
  ghostBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card,
  },
  ghostBtnText: { fontSize: 13, fontWeight: "800" as const, color: c.text },
  smallPrimary: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderCurve: "continuous" as const,
    backgroundColor: c.blue,
  },
  smallPrimaryText: { fontSize: 13, fontWeight: "800" as const, color: "#fff" },

  emptyCard: {
    padding: 24,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    alignItems: "center" as const,
    gap: 8,
  },
  emptyTitle: { fontSize: 14, fontWeight: "800" as const, color: c.text },
  emptyCopy: {
    fontSize: 12.5,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 18,
  },

  section: { gap: 10 },
  sectionHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 10,
  },
  sectionTitle: { fontSize: 14, fontWeight: "800" as const, color: c.text },
  sectionCount: { fontSize: 11.5, fontWeight: "600" as const, color: c.muted3 },
  sectionActions: { flexDirection: "row" as const, alignItems: "center" as const, gap: 14 },
  link: { fontSize: 12.5, fontWeight: "700" as const, color: c.blue },

  grid: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 10 },
  tile: {
    borderRadius: 14,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
  },
  tilePhoto: {
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  tileName: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 13,
    fontWeight: "700" as const,
    color: c.text,
  },

  editorCard: {
    marginTop: 4,
    padding: 14,
    gap: 14,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.borderStrong,
  },
  editorHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  editorTitle: { fontSize: 15, fontWeight: "800" as const, color: c.text },
  editorActions: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
  dangerBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  dangerBtnText: { fontSize: 13.5, fontWeight: "800" as const, color: c.danger },

  chipRow: { flexDirection: "row" as const, gap: 8, paddingRight: 8 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  chipOn: { backgroundColor: c.blue, borderColor: c.blue },
  chipText: { fontSize: 12.5, fontWeight: "700" as const, color: c.muted },
  chipTextOn: { color: "#fff" },

  photoRow: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 10 },
  photoThumb: {
    width: 74,
    height: 74,
    borderRadius: 12,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
    overflow: "hidden" as const,
  },
  photoRemove: {
    position: "absolute" as const,
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  modalScrim: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center" as const,
    padding: 22,
  },
  modalCard: {
    padding: 16,
    gap: 14,
    borderRadius: 20,
    borderCurve: "continuous" as const,
    backgroundColor: c.surface,
  },
  photoAdd: {
    width: 74,
    height: 74,
    borderRadius: 12,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    borderStyle: "dashed" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
}));
