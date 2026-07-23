"use client";

/* ---------------------------------------------------------------------------
   API & Integrations — client wrappers over the `integrations` /
   `integrations-dispatch` edge functions (service-role, staff-gated).
   Secrets are never returned except once on create (api key, webhook secret).
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";

export type IntegrationsCatalog = { events: string[]; scopes: string[] };

export type ApiKeyRow = {
  id: string;
  name: string;
  env: "live" | "test";
  key_prefix: string;
  last4: string;
  scopes: string[];
  last_used_at: string | null;
  request_count: number;
  revoked_at: string | null;
  created_at: string;
};

export type WebhookRow = {
  id: string;
  url: string;
  description: string;
  events: string[];
  active: boolean;
  last_delivery_at: string | null;
  failure_count: number;
  created_at: string;
  secret: string; // masked
};

export type WebhookDelivery = {
  id: string;
  endpoint_id: string;
  topic: string;
  status: "pending" | "success" | "failed";
  attempts: number;
  response_status: number | null;
  response_ms: number | null;
  error: string | null;
  created_at: string;
  delivered_at: string | null;
};

export type ConnectorRow = {
  id: string;
  kind: string;
  vendor: string;
  name: string;
  enabled: boolean;
  events: string[];
  config: Record<string, unknown>;
  webhook_url: string | null;
  api_key: string; // masked
  api_secret: string; // masked
  secret: string; // masked
  last_run_at: string | null;
  last_ok: boolean | null;
  last_error: string | null;
  created_at: string;
};

export type IntegrationsOverview = {
  activeKeys: number;
  activeWebhooks: number;
  activeConnectors: number;
  pendingDeliveries: number;
  apiCalls24h: number;
  unprocessedEvents: number;
};

/** Public base URL of the REST gateway (for docs / copy). */
export const API_GATEWAY_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/functions/v1/api-gateway`;

async function fnError(err: unknown): Promise<string | null> {
  try {
    const ctx = (err as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      const b = await ctx.json();
      if (b && typeof b.error === "string") return b.error;
    }
  } catch {
    /* ignore */
  }
  return (err as { message?: string })?.message ?? null;
}

async function call<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<{ data?: T; error?: string }> {
  if (!supabase) return { error: "Supabase not configured" };
  const { data, error } = await supabase.functions.invoke("integrations", { body });
  if (error) return { error: (data as { error?: string } | null)?.error || (await fnError(error)) || "Request failed" };
  const res = (data ?? {}) as { error?: string } & T;
  if (res.error) return { error: res.error };
  return { data: res as T };
}

/* ---------------------------------- reads --------------------------------- */

export function fetchOverview() {
  return call<{ catalog: IntegrationsCatalog; counts: IntegrationsOverview }>({ action: "overview" });
}
export function listKeys() {
  return call<{ catalog: IntegrationsCatalog; keys: ApiKeyRow[] }>({ action: "list_keys" });
}
export function listWebhooks() {
  return call<{ catalog: IntegrationsCatalog; webhooks: WebhookRow[]; deliveries: WebhookDelivery[] }>({ action: "list_webhooks" });
}
export function listConnectors() {
  return call<{ catalog: IntegrationsCatalog; connectors: ConnectorRow[] }>({ action: "list_connectors" });
}

/* --------------------------------- writes --------------------------------- */

export function createKey(input: { name: string; env: "live" | "test"; scopes: string[] }) {
  return call<{ key: string; record: Partial<ApiKeyRow> }>({ action: "create_key", ...input });
}
export function revokeKey(id: string) {
  return call({ action: "revoke_key", id });
}

export function saveWebhook(input: { id?: string; url: string; description?: string; events: string[]; active?: boolean }) {
  return call<{ id: string; secret?: string }>({ action: "save_webhook", ...input });
}
export function deleteWebhook(id: string) {
  return call({ action: "delete_webhook", id });
}
export function testWebhook(id: string) {
  return call<{ ok: boolean; status?: number; ms?: number; detail: string }>({ action: "test_webhook", id });
}

export function saveConnector(input: {
  id?: string;
  kind: string;
  vendor?: string;
  name: string;
  enabled?: boolean;
  events: string[];
  config?: Record<string, unknown>;
  webhook_url?: string;
  api_key?: string;
  api_secret?: string;
  secret?: string;
}) {
  return call<{ id: string }>({ action: "save_connector", ...input });
}
export function deleteConnector(id: string) {
  return call({ action: "delete_connector", id });
}
export function testConnector(id: string) {
  return call<{ ok: boolean; status?: number; detail: string }>({ action: "test_connector", id });
}

export function emitTestEvent(topic = "test.ping") {
  return call<{ topic: string }>({ action: "emit_test_event", topic });
}

/* ------------------------------- dispatcher ------------------------------- */

export type DispatchResult = {
  processedEvents: number;
  fannedOut: number;
  connectorsRun: number;
  delivered: number;
  succeeded: number;
  failed: number;
};

/** Run the outbox → webhook/connector delivery worker now (staff-triggered). */
export async function runDispatch(mode: "drain" | "deliver" = "drain"): Promise<{ data?: DispatchResult; error?: string }> {
  if (!supabase) return { error: "Supabase not configured" };
  const { data, error } = await supabase.functions.invoke("integrations-dispatch", { body: { mode } });
  if (error) return { error: (data as { error?: string } | null)?.error || (await fnError(error)) || "Dispatch failed" };
  const res = (data ?? {}) as { error?: string } & DispatchResult;
  if (res.error) return { error: res.error };
  return { data: res };
}
