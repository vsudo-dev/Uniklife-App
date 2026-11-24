"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "@/components/ui/icons";
import {
  ChevronRight,
  FileText,
  LifeBuoy,
  Loader2,
  LogOut,
  Palette,
  Scale,
  Shield,
  Trash2,
} from "@/components/ui/icons";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { FontPicker } from "@/components/settings/font-picker";
import { LanguageScreen } from "@/components/i18n/language-screen";
import { NotificationPrefsScreen } from "@/components/notifications/notification-prefs-screen";
import { setToastSoundEnabled } from "@/lib/toast-sound";
import { loadUserSettings, subscribeUserSettings } from "@/lib/user-settings";
import { requestAccountDeletion } from "@/lib/auth-security";
import { toast, useStore } from "@/lib/store";
import { signOutUser } from "@/lib/supabase/auth";
import { SettingsSection } from "./section";

/* The non-security groups of the single Settings page — Preferences, Privacy &
   data and Sign out. Account + Security live in SecurityScreen because they
   share its auth/session data; SettingsShell stacks them in order. */

/** Theme, language & region, notifications. */
export function PreferencesSection() {
  const authUser = useStore((s) => s.authUser);

  // Keep the toast-sound module in step with the cloud copy of the setting.
  useEffect(() => {
    if (!authUser?.id) return;
    void loadUserSettings(authUser.id).then((s) => setToastSoundEnabled(s.toastSound));
    return subscribeUserSettings(authUser.id, (s) => setToastSoundEnabled(s.toastSound));
  }, [authUser?.id]);

  return (
    <SettingsSection id="preferences" title="Preferences">
      <div className="card divide-y divide-line overflow-hidden">
        <RowShell icon={Palette} label="Theme" description="Dark by default · switch anytime">
          <ThemeToggle />
        </RowShell>
      </div>
      <FontPicker />
      <div id="language" className="scroll-mt-[calc(var(--topbar-h,3.5rem)+1rem)]">
        <LanguageScreen />
      </div>
      <div id="notifications" className="scroll-mt-[calc(var(--topbar-h,3.5rem)+1rem)] space-y-2">
        <p className="px-1 text-[12px] font-semibold text-ink-2">Notifications</p>
        <NotificationPrefsScreen />
      </div>
    </SettingsSection>
  );
}

/** Help, legal pages and account deletion. */
export function PrivacySection() {
  const router = useRouter();
  const [del, setDel] = useState(false);
  const [delBusy, setDelBusy] = useState(false);

  return (
    <SettingsSection id="privacy" title="Privacy & data">
      <div className="card divide-y divide-line overflow-hidden">
        <NavRow icon={LifeBuoy} label="Help Center" onClick={() => router.push("/content/help/getting-started")} />
        <NavRow icon={Shield} label="Privacy policy" onClick={() => router.push("/privacy")} />
        <NavRow icon={FileText} label="Terms of service" onClick={() => router.push("/terms")} />
        <NavRow icon={Scale} label="Refund policy" onClick={() => router.push("/refund")} />
        <button
          type="button"
          onClick={() => setDel(true)}
          className="w-full text-left transition hover:bg-danger/5"
        >
          <RowShell
            icon={Trash2}
            tone="danger"
            label="Delete account"
            description="Permanently delete your account and data (completes within 30 days)"
          >
            <ChevronRight className="size-4 shrink-0 text-ink-3" />
          </RowShell>
        </button>
      </div>

      <Modal
        open={del}
        onClose={() => setDel(false)}
        title="Delete your account?"
        sub="This starts permanent deletion of your account and data."
      >
        <p className="text-[13px] text-ink-2">
          Your account and personal data are deleted within 30 days, as described in our Privacy
          Policy. Records we must keep by law (for example tax invoices) are retained only as long
          as required. This cannot be undone.
        </p>
        <div className="mt-4 flex gap-2">
          <button type="button" className={btn("soft", "md", "flex-1")} onClick={() => setDel(false)}>
            Cancel
          </button>
          <button
            type="button"
            disabled={delBusy}
            className={btn("danger", "md", "flex-1")}
            onClick={() => {
              void (async () => {
                setDelBusy(true);
                const res = await requestAccountDeletion();
                setDelBusy(false);
                if (!res.ok) {
                  toast(res.error || "Could not request deletion", "danger");
                  return;
                }
                setDel(false);
                toast("Deletion requested — completes within 30 days", "info");
                await signOutUser("global");
                router.replace("/login");
              })();
            }}
          >
            {delBusy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            Delete my account
          </button>
        </div>
        <p className="mt-3 text-[11px] text-ink-3">
          Prefer email? Write to info@uniklife.com from your registered address with the subject
          &quot;Delete my account&quot;.
        </p>
      </Modal>
    </SettingsSection>
  );
}

/** Sign out of this device, with a confirm. */
export function SignOutCard() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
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

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Sign out?"
        sub="You can always sign back in with the same account."
      >
        <div className="flex gap-2">
          <button type="button" onClick={() => setOpen(false)} className={btn("outline", "md", "flex-1")}>
            Stay signed in
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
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
    </>
  );
}

export function RowShell({
  icon: Icon,
  label,
  description,
  tone,
  children,
}: {
  icon: LucideIcon;
  label: string;
  description?: string;
  tone?: "danger";
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 p-3.5 sm:px-4">
      <span
        className={
          tone === "danger"
            ? "flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-danger/10 text-danger"
            : "flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-card-2 text-ink-2"
        }
      >
        <Icon className="size-[18px]" strokeWidth={1.9} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[13px] font-semibold tracking-tight${tone === "danger" ? " text-danger" : ""}`}>
          {label}
        </span>
        {description && <span className="mt-0.5 block text-[11px] text-ink-3">{description}</span>}
      </span>
      {children}
    </div>
  );
}

export function NavRow({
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
