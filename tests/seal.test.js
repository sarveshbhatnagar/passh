import { describe, expect, it } from "vitest";
import { b64uDecode, b64uEncode, newKeyPair, openBox } from "../src/shared/seal.js";

// Reference sealer written the same way as the vault's sealTo()
// (aurkyon packages/vault/src/crypto.ts), using WebCrypto.
const P256 = { name: "ECDH", namedCurve: "P-256" };
async function seal(devicePublicB64u, plaintext, aad) {
  const device = await crypto.subtle.importKey("raw", b64uDecode(devicePublicB64u), P256, false, []);
  const eph = await crypto.subtle.generateKey(P256, true, ["deriveBits"]);
  const epkRaw = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const shared = await crypto.subtle.deriveBits({ name: "ECDH", public: device }, eph.privateKey, 256);
  const hkdf = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: epkRaw, info: new TextEncoder().encode("aurkyon-logins/v1") },
    hkdf,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(aad) },
    key,
    new TextEncoder().encode(plaintext),
  );
  return { epk: b64uEncode(epkRaw), iv: b64uEncode(iv), ct: b64uEncode(ct) };
}

describe("sealed hand-off", () => {
  it("round-trips base64url", () => {
    const bytes = crypto.getRandomValues(new Uint8Array(65));
    expect(Array.from(b64uDecode(b64uEncode(bytes)))).toEqual(Array.from(bytes));
  });

  it("exports a raw uncompressed P-256 public key and keeps the private key unextractable", async () => {
    const kp = await newKeyPair();
    expect(b64uDecode(kp.publicKey)).toHaveLength(65);
    expect(kp.privateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("pkcs8", kp.privateKey)).rejects.toThrow();
  });

  it("opens a box sealed for this fill", async () => {
    const kp = await newKeyPair();
    const box = await seal(kp.publicKey, JSON.stringify({ username: "u", password: "p" }), "fill:f1");
    expect(await openBox(kp.privateKey, box, "f1")).toEqual({ username: "u", password: "p" });
  });

  it("refuses a box for another fill, another key, or a tampered box", async () => {
    const kp = await newKeyPair();
    const other = await newKeyPair();
    const box = await seal(kp.publicKey, JSON.stringify({ password: "p" }), "fill:f1");
    await expect(openBox(kp.privateKey, box, "f2")).rejects.toThrow();
    await expect(openBox(other.privateKey, box, "f1")).rejects.toThrow();
    const ct = b64uDecode(box.ct);
    ct[0] ^= 1;
    await expect(openBox(kp.privateKey, { ...box, ct: b64uEncode(ct) }, "f1")).rejects.toThrow();
  });
});
