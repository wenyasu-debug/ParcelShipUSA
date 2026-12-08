import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type LocalUpsFile = {
  clientId?: string;
  clientSecret?: string;
  accountNumber?: string;
  apiKey?: string;
  carrierAccountId?: string;
};

/** Read `.grok/ups.local.json`. Server-only — routes must not import this file. */
export function readLocalUpsFile(): LocalUpsFile | null {
  const path = fileURLToPath(new URL("../../../.grok/ups.local.json", import.meta.url));
  try {
    return JSON.parse(readFileSync(path, "utf8")) as LocalUpsFile;
  } catch (err) {
    console.error("[ups] no local connection file", path, err instanceof Error ? err.message : err);
    return null;
  }
}
