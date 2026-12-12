// Settings kept in chrome.storage.local: the vault's extension URL and this
// browser's device token. The token is what lets this browser receive
// approved fills, so it never leaves the extension except to the vault.

export const DEFAULT_VAULT_URL = "https://vault.aurkyon.com";

export async function getConfig() {
  const c = await chrome.storage.local.get(["vaultUrl", "deviceToken", "deviceLabel", "status"]);
  return {
    vaultUrl: (c.vaultUrl || DEFAULT_VAULT_URL).replace(/\/+$/, ""),
    deviceToken: c.deviceToken || null,
    deviceLabel: c.deviceLabel || null,
    status: c.status || (c.deviceToken ? "paired" : "unpaired"),
  };
}

export async function setConfig(patch) {
  await chrome.storage.local.set(patch);
}

/** Only https vault URLs, except localhost for development. */
export function validVaultUrl(value) {
  try {
    const u = new URL(value);
    if (u.username || u.password) return false;
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

export async function vaultFetch(cfg, path, { method = "GET", body } = {}) {
  if (!validVaultUrl(cfg.vaultUrl)) throw new Error("vault URL must be https");
  return fetch(`${cfg.vaultUrl}${path}`, {
    method,
    headers: {
      ...(cfg.deviceToken ? { authorization: `Bearer ${cfg.deviceToken}` } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
    credentials: "omit",
  });
}
