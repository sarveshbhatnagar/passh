import { DEFAULT_VAULT_URL, getConfig, setConfig, validVaultUrl, vaultFetch } from "./shared/config.js";

const $ = (id) => document.getElementById(id);

function show(text, cls) {
  const s = $("status");
  s.textContent = text;
  s.className = cls || "";
}

async function render() {
  const cfg = await getConfig();
  $("vaultUrl").value = cfg.vaultUrl || DEFAULT_VAULT_URL;
  if (cfg.deviceToken) {
    show(`Paired as "${cfg.deviceLabel || "Browser"}". Approved fills from Aurkyon will run in this browser.`, "ok");
    $("pair").hidden = true;
    $("unpair").hidden = false;
  } else {
    show(cfg.status === "unpaired" ? "Not paired. This browser will not fill anything." : "Not paired.");
    $("pair").hidden = false;
    $("unpair").hidden = true;
  }
}

$("pair").addEventListener("submit", async (e) => {
  e.preventDefault();
  const vaultUrl = $("vaultUrl").value.trim().replace(/\/+$/, "");
  if (!validVaultUrl(vaultUrl)) return show("The vault URL must start with https://", "err");
  const label = $("label").value.trim() || "Agent browser";
  show("Pairing…");
  try {
    const res = await vaultFetch({ vaultUrl, deviceToken: null }, "/ext/pair", {
      method: "POST",
      body: { code: $("code").value.trim(), label },
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      return show(j.error || `Pairing failed (${res.status})`, "err");
    }
    const { device_token } = await res.json();
    await setConfig({ vaultUrl, deviceToken: device_token, deviceLabel: label, status: "paired" });
    $("code").value = "";
    await render();
  } catch {
    show("Could not reach the vault. Check the URL.", "err");
  }
});

$("unpair").addEventListener("click", async () => {
  await setConfig({ deviceToken: null, status: "unpaired" });
  show("Unpaired here. Also remove this browser on the Logins page in Aurkyon.");
  await render();
});

void render();
