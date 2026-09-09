"use client";

import { useSyncExternalStore } from "react";
import {
  getConvMeta,
  getConvMetaVersion,
  subscribeConvMeta,
  type ConvMeta,
} from "@/lib/chat";

/**
 * The shape of a room, read from the cache the conversation loader fills.
 *
 * Kept out of the global store on purpose. The store holds what changes by the
 * second — unread, typing, presence — and re-renders every subscriber when any
 * of it moves. Whether a thread is a channel, and whether I may post in it,
 * changes when an admin says so and not otherwise.
 */
export function useConvMetaVersion(): number {
  return useSyncExternalStore(subscribeConvMeta, getConvMetaVersion, () => 0);
}

export function useConvMeta(conversationId?: string): ConvMeta | undefined {
  useConvMetaVersion();
  return conversationId ? getConvMeta(conversationId) : undefined;
}

/** True for anything that is not a one-to-one thread. */
export function isRoom(meta?: ConvMeta): boolean {
  return meta?.kind === "group" || meta?.kind === "channel";
}
