// Opening the sealed box the vault sends. Same algorithm as the vault
// (aurkyon packages/vault/src/crypto.ts):
//   ECDH P-256 (our one-time key x the vault's one-time key)
//   -> HKDF-SHA256 (salt = vault's public key, info = "aurkyon-logins/v1")
//   -> AES-256-GCM with associated data "fill:<fill id>".
// A fresh key pair is made for every fill and thrown away afterwards.

const P256 = { name: "ECDH", namedCurve: "P-256" };
const INFO = new TextEncoder().encode("aurkyon-logins/v1");

export function b64uEncode(bytes) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64uDecode(str) {
  const pad = "=".repeat((4 - (str.length % 4)) % 4);
  const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** One-time key pair. The private key is not extractable. */
export async function newKeyPair() {
  const pair = await crypto.subtle.generateKey(P256, false, ["deriveBits"]);
  const raw = await crypto.subtle.exportKey("raw", pair.publicKey);
  return { privateKey: pair.privateKey, publicKey: b64uEncode(raw) };
}

/** Open a box made by the vault for this fill. Throws if anything is off. */
export async function openBox(privateKey, box, fillId) {
  const epkRaw = b64uDecode(box.epk);
  const epk = await crypto.subtle.importKey("raw", epkRaw, P256, false, []);
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: epk }, privateKey, 256);
  const hkdf = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: epkRaw, info: INFO },
    hkdf,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64uDecode(box.iv), additionalData: new TextEncoder().encode(`fill:${fillId}`) },
    key,
    b64uDecode(box.ct),
  );
  return JSON.parse(new TextDecoder().decode(pt));
}
