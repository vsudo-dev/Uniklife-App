"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "@/components/ui/icons";
import {
  BadgeCheck,
  Bell,
  Building2,
  ChevronRight,
  LifeBuoy,
  Loader2,
  Lock,
  LogOut,
  Palette,
  Volume2,
  UserRound,
} from "@/components/ui/icons";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { playToastSound, setToastSoundEnabled } from "@/lib/toast-sound";
import {
  loadUserSettings,
  patchUserSettings,
  subscribeUserSettings,
  type UserSettings,
} from "@/lib/user-settings";
import { toast, useStore } from "@/lib/store";
import { signOutUser } from "@/lib/supabase/auth";

export function SettingsScreen() {
  const router = useRouter();
  const authUser = useStore((s) => s.authUser);
  const profile = useStore((s) => s.userProfile);
  const business = useStore((s) => s.userBusiness);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [signOut, setSignOut] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!authUser?.id) {
      setSettings(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const s = await loadUserSettings(authUser.id);
    setSettings(s);
    // Keep toast sound module in sync with cloud
    setToastSoundEnabled(s.toastSound);
    setLoading(false);
  }, [authUser?.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!authUser?.id) return;
    return subscribeUserSettings(authUser.id, (s) => {
      setSettings(s);
      setToastSoundEnabled(s.toastSound);
    });
  }, [authUser?.id]);

  async function toggle(
    key: keyof UserSettings,
    next: boolean,
    successOn: string,
    successOff: string,
  ) {
    if (!settings || !authUser?.id) return;
    const prev = settings;
    setSettings({ ...settings, [key]: next });
    setSaving(String(key));
    const res = await patchUserSettings({ [key]: next }, authUser.id);
    setSaving(null);
    if (!res.ok) {
      setSettings(prev);
      toast(res.error || "Could not save setting", "danger");
      return;
    }
    if (res.settings) setSettings(res.settings);
    if (key === "toastSound") {
      setToastSoundEnabled(next);
      if (next) playToastSound("success");
    }
    toast(next ? successOn : successOff, next ? "success" : "info");
  }

  if (!authUser) {
    return (
      <div className="card space-y-3 p-6 text-center">
        <p className="text-[14px] font-bold">Sign in required</p>
        <p className="text-[12px] text-ink-3">Settings sync to your account in real time.</p>
        <button type="button" className={btn("primary", "md")} onClick={() => router.push("/login?next=/settings")}>
          Sign in
        </button>
      </div>
    );
  }

  if (loading || !settings) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading settings…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Group title="Account">
        <NavRow
          icon={UserRound}
          label="Profile details"
          value={profile.name || authUser.name || "—"}
          onClick={() => router.push("/profile")}
        />
        <NavRow
          icon={Building2}
          label="Business profiles"
          value={business.name?.trim() || "Manage"}
          onClick={() => router.push("/businesses")}
        />
        <NavRow
          icon={BadgeCheck}
          label="Email"
          value={authUser.email || profile.email || "—"}
          onClick={() => router.push("/settings/security")}
        />
      </Group>

      <Group title="Preferences">
        <ToggleRow
          icon={Bell}
          label="Notifications"
          description="Push, email and in-app alerts"
          on={settings.notificationsEnabled}
          busy={saving === "notificationsEnabled"}
          onToggle={() =>
            void toggle(
              "notificationsEnabled",
              !settings.notificationsEnabled,
              "Notifications on",
              "Notifications paused",
            )
          }
        />
        <ToggleRow
          icon={Volume2}
          label="Toast sound"
          description="Soft chime when notifications appear"
          on={settings.toastSound}
          busy={saving === "toastSound"}
          onToggle={() =>
            void toggle("toastSound", !settings.toastSound, "Toast sound on", "Toast sound off")
          }
        />
        <ToggleRow
          icon={Lock}
          label="Private profile"
          description="Only connections can view full profile"
          on={settings.privateProfile}
          busy={saving === "privateProfile"}
          onToggle={() =>
            void toggle(
              "privateProfile",
              !settings.privateProfile,
              "Profile is private",
              "Profile is public",
            )
          }
        />
        <ThemeRow />
      </Group>

      <Group title="Support">
        <NavRow
          icon={LifeBuoy}
          label="Help Center"
          onClick={() => router.push("/content/help/getting-started")}
        />
      </Group>

      <button
        type="button"
        onClick={() => setSignOut(true)}
        className="card flex w-full items-center gap-3 p-3.5 text-left transition hover:border-danger/30 hover:bg-danger/5"
      >
        <span className="flex size-10 items-center justify-center rounded-[12px] bg-danger/10 text-danger">
          <LogOut className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-danger">Sign out</span>
          <span className="block text-[11px] text-ink-3">Ends this session on this device</span>
        </span>
      </button>

      {settings.updatedAt && (
        <p className="text-center text-[11px] text-ink-3">
          Synced · last updated {new Date(settings.updatedAt).toLocaleString("en-IN")}
        </p>
      )}

      <Modal
        open={signOut}
        onClose={() => setSignOut(false)}
        title="Sign out?"
        sub="You can always sign back in with the same account."
      >
        <div className="flex gap-2">
          <button type="button" onClick={() => setSignOut(false)} className={btn("outline", "md", "flex-1")}>
            Stay signed in
          </button>
          <button
            type="button"
            onClick={() => {
              setSignOut(false);
              void (async () => {
                await signOutUser();
                toast("Signed out", "info");
                router.replace("/login");
              })();
            }}
            className={btn("danger", "md", "flex-1")}
          >
            Sign out
          </button>
        </div>
      </Modal>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <p className="section-label">{title}</p>
      <div className="card divide-y divide-line overflow-hidden">{children}</div>
    </section>
  );
}

function RowShell({
  icon: Icon,
  label,
  description,
  children,
}: {
  icon: LucideIcon;
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 p-3.5 sm:px-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-card-2 text-ink-2">
        <Icon className="size-[18px]" strokeWidth={1.9} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold tracking-tight">{label}</span>
        {description && <span className="mt-0.5 block text-[11px] text-ink-3">{description}</span>}
      </span>
      {children}
    </div>
  );
}

function NavRow({
  icon,
  label,
  value,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  value?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="w-full text-left transition hover:bg-card-2">
      <RowShell icon={icon} label={label}>
        {value && (
          <Chip className="max-w-[9rem] truncate border border-line bg-card-2 font-semibold text-ink-3">
            {value}
          </Chip>
        )}
        <ChevronRight className="size-4 shrink-0 text-ink-3" />
      </RowShell>
    </button>
  );
}

function ToggleRow({
  icon,
  label,
  description,
  on,
  onToggle,
  busy,
}: {
  icon: LucideIcon;
  label: string;
  description?: string;
  on: boolean;
  onToggle: () => void;
  busy?: boolean;
}) {
  return (
    <RowShell icon={icon} label={label} description={description}>
      {busy ? (
        <Loader2 className="size-4 animate-spin text-ink-3" />
      ) : (
        <Switch on={on} onToggle={onToggle} label={label} />
      )}
    </RowShell>
  );
}

function ThemeRow() {
  return (
    <RowShell icon={Palette} label="Theme" description="Light by default · switch anytime">
      <ThemeToggle />
    </RowShell>
  );
}
