import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { COMPANY_NAME } from "@/lib/brand";
import { getSql } from "@/lib/db";
import { requirePermission } from "@/lib/server/rbac";
import {
  easypostEnvironment,
  isEasyPostKey,
  shopEasyPostRates,
  type EasyPostCredentials,
} from "@/lib/shipping/easypost";
import { sanitizeCopied, type UpsEnvironment } from "@/lib/shipping/ups";

export type UpsStatus = {
  configured: boolean;
  environment: UpsEnvironment;
  apiKeyMasked: string | null;
  carrierAccountMasked: string | null;
  hasKey: boolean;
  connectedAt: string | null;
  lastError: string | null;
};

function mask(value: string | null, keep = 4): string | null {
  if (!value) return null;
  if (value.length <= keep) return "•".repeat(value.length);
  return `${"•".repeat(Math.max(0, value.length - keep))}${value.slice(-keep)}`;
}

async function requireOperator(userId: string) {
  await requirePermission(userId, "carriers");
}

function rowToCreds(row: Record<string, unknown> | undefined): EasyPostCredentials | null {
  if (!row) return null;
  if (String(row.ups_client_id ?? "") !== "easypost") return null;
  const apiKey = sanitizeCopied(String(row.ups_client_secret ?? ""));
  if (!isEasyPostKey(apiKey)) return null;
  const carrier = sanitizeCopied(String(row.ups_account_number ?? ""));
  return {
    apiKey,
    carrierAccountId: carrier.startsWith("ca_") ? carrier : null,
    environment: easypostEnvironment(apiKey),
  };
}

let localUpsApplied = false;

/** Apply `.grok/ups.local.json` when it holds an EasyPost API key. UPS OAuth keys are ignored. */
async function ensureLocalUps(): Promise<void> {
  if (localUpsApplied) return;
  const { readLocalUpsFile } = await import("./ups-local.server");
  const parsed = readLocalUpsFile();
  const apiKey = sanitizeCopied(String(parsed?.apiKey ?? ""));
  if (!parsed || !isEasyPostKey(apiKey)) {
    localUpsApplied = true;
    return;
  }
  const carrier = sanitizeCopied(String(parsed.carrierAccountId ?? ""));
  const environment = easypostEnvironment(apiKey);
  const sql = await getSql();
  const existing = await sql`select ups_client_secret from platform_settings where id = 1`;
  const same = sanitizeCopied(String(existing[0]?.ups_client_secret ?? "")) === apiKey;
  if (!same) {
    await sql`
      insert into platform_settings (
        id, default_markup_percent, ups_client_id, ups_client_secret, ups_account_number,
        ups_environment, ups_access_token, ups_token_expires_at, ups_last_error
      ) values (
        1, 15, 'easypost', ${apiKey}, ${carrier.startsWith("ca_") ? carrier : null}, ${environment}, null, null, null
      )
      on conflict (id) do update set
        ups_client_id = 'easypost',
        ups_client_secret = ${apiKey},
        ups_account_number = ${carrier.startsWith("ca_") ? carrier : null},
        ups_environment = ${environment},
        ups_access_token = null,
        ups_token_expires_at = null,
        ups_last_error = null
    `;
    console.info(`[easypost] rating connected (${environment})`);
  }
  localUpsApplied = true;
}

export async function loadEasyPostCredentials(): Promise<EasyPostCredentials | null> {
  await ensureLocalUps();
  const sql = await getSql();
  const rows = await sql`select * from platform_settings where id = 1`;
  return rowToCreds(rows[0]);
}

export async function loadUpsCredentials(): Promise<EasyPostCredentials | null> {
  return loadEasyPostCredentials();
}

function statusFromRow(row: Record<string, unknown> | undefined): UpsStatus {
  const creds = rowToCreds(row);
  const key = creds?.apiKey ?? "";
  return {
    configured: Boolean(creds),
    environment: creds?.environment ?? "sandbox",
    apiKeyMasked: key ? mask(key, 4) : null,
    carrierAccountMasked: creds?.carrierAccountId ? mask(creds.carrierAccountId, 4) : null,
    hasKey: Boolean(key),
    connectedAt: row?.ups_connected_at == null ? null : String(row.ups_connected_at),
    lastError: row?.ups_last_error == null ? null : String(row.ups_last_error),
  };
}

export const getUpsStatus = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<UpsStatus> => {
    await requireOperator(context.userId);
    await loadEasyPostCredentials();
    const sql = await getSql();
    const rows = await sql`select * from platform_settings where id = 1`;
    return statusFromRow(rows[0]);
  });

export const getRateSource = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async (): Promise<{ source: "ups" | "estimated"; environment: UpsEnvironment | null }> => {
    const creds = await loadEasyPostCredentials();
    return {
      source: creds ? "ups" : "estimated",
      environment: creds?.environment ?? null,
    };
  });

export type SaveUpsInput = {
  apiKey: string;
  carrierAccountId: string;
};

export const saveUpsSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: SaveUpsInput) => data)
  .handler(async ({ context, data }): Promise<UpsStatus> => {
    await requireOperator(context.userId);
    const sql = await getSql();
    const existing = await sql`select ups_client_id, ups_client_secret, ups_account_number from platform_settings where id = 1`;
    const storedKey =
      String(existing[0]?.ups_client_id ?? "") === "easypost"
        ? sanitizeCopied(String(existing[0]?.ups_client_secret ?? ""))
        : "";
    const apiKey = sanitizeCopied(data.apiKey) || storedKey;
    if (!isEasyPostKey(apiKey)) {
      throw new Error("Paste an EasyPost API key. Test keys start with EZTK, live keys with EZAK.");
    }
    const carrier = sanitizeCopied(data.carrierAccountId);
    if (carrier && !carrier.startsWith("ca_")) {
      throw new Error("Carrier account id looks like ca_… from easypost.com. Leave it blank to rate every UPS account on the key.");
    }
    const environment = easypostEnvironment(apiKey);
    await sql`
      insert into platform_settings (
        id, default_markup_percent, ups_client_id, ups_client_secret, ups_account_number,
        ups_environment, ups_access_token, ups_token_expires_at, ups_last_error
      ) values (
        1, 15, 'easypost', ${apiKey}, ${carrier || null}, ${environment}, null, null, null
      )
      on conflict (id) do update set
        ups_client_id = 'easypost',
        ups_client_secret = ${apiKey},
        ups_account_number = ${carrier || null},
        ups_environment = ${environment},
        ups_access_token = null,
        ups_token_expires_at = null,
        ups_last_error = null
    `;
    const rows = await sql`select * from platform_settings where id = 1`;
    return statusFromRow(rows[0]);
  });

const TEST_FROM = {
  name: COMPANY_NAME,
  street1: "101 W Ridgely Rd",
  city: "Timonium",
  state: "MD",
  postalCode: "21093",
  country: "US",
  phone: "4105550100",
  isResidential: false,
};

const TEST_TO = {
  name: "Ada Lovelace",
  street1: "4800 North Point Pkwy",
  city: "Alpharetta",
  state: "GA",
  postalCode: "30022",
  country: "US",
  phone: "7705550199",
  isResidential: false,
};

export const testUpsConnection = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ ok: true; services: number } | { ok: false; reason: string }> => {
    await requireOperator(context.userId);
    const creds = await loadEasyPostCredentials();
    const sql = await getSql();
    if (!creds) return { ok: false, reason: "Save an EasyPost API key first." };
    try {
      const quotes = await shopEasyPostRates({
        creds,
        from: TEST_FROM,
        to: TEST_TO,
        pkg: {
          weightLb: 5,
          lengthIn: 12,
          widthIn: 9,
          heightIn: 6,
          packageType: "customer_packaging",
        },
        markupPercent: 0,
      });
      await sql`
        update platform_settings
        set ups_connected_at = now(), ups_last_error = null
        where id = 1
      `;
      return { ok: true, services: quotes.length };
    } catch (err) {
      const reason = err instanceof Error ? err.message : "EasyPost rating failed.";
      await sql`update platform_settings set ups_last_error = ${reason} where id = 1`;
      return { ok: false, reason };
    }
  });

export const disconnectUps = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<UpsStatus> => {
    await requireOperator(context.userId);
    const sql = await getSql();
    await sql`
      update platform_settings set
        ups_client_id = null,
        ups_client_secret = null,
        ups_account_number = null,
        ups_access_token = null,
        ups_token_expires_at = null,
        ups_connected_at = null,
        ups_last_error = null
      where id = 1
    `;
    const rows = await sql`select * from platform_settings where id = 1`;
    return statusFromRow(rows[0]);
  });
