"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { btn } from "@/components/ui/button";
import { EnquiryModal } from "@/components/actions/enquiry-modal";
import {
  ConnectButton,
  EnrollButton,
  JoinButton,
  RegisterButton,
} from "@/components/actions/buttons";
import { sendEnquiry, startChatWith } from "@/lib/store";
import type { UniversalEntity } from "@/lib/entities";

function MessageCTA({ name }: { name: string }) {
  const router = useRouter();
  return (
    <button
      onClick={() => {
        startChatWith(name);
        router.push("/messages");
      }}
      className={btn("soft", "sm")}
    >
      Message
    </button>
  );
}

function EnquireCTA({ name, label, cta }: { name: string; label: string; cta?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className={btn("primary", "sm")}>
        {label}
      </button>
      <EnquiryModal
        open={open}
        onClose={() => setOpen(false)}
        title={`${label} — ${name}`}
        target={name}
        cta={cta}
        onSubmit={() => sendEnquiry(name)}
      />
    </>
  );
}

/* The type-specific primary action for an entity (the "one universal action bar"). */
export function EntityPrimary({ entity }: { entity: UniversalEntity }) {
  switch (entity.type) {
    case "business":
      return (
        <>
          <EnquireCTA name={entity.owner} label="Enquire" />
          <MessageCTA name={entity.owner} />
        </>
      );
    case "product":
      return (
        <>
          <EnquireCTA name={entity.owner} label="Get quote" cta="Request quote" />
          <MessageCTA name={entity.owner} />
        </>
      );
    case "event":
      return <RegisterButton id={entity.id} />;
    case "community":
      return <JoinButton id={entity.id} />;
    case "course":
      return <EnrollButton id={entity.id} />;
    case "post":
      return (
        <Link href="/home" className={btn("primary", "sm")}>
          Open in feed
        </Link>
      );
    case "profile":
      return (
        <>
          <ConnectButton name={entity.owner} />
          <MessageCTA name={entity.owner} />
        </>
      );
    default:
      return null;
  }
}
