// Service worker: long-polls the vault for fill jobs and hands each to
// handleJob(). chrome.alarms restarts the loop whenever Chrome has put the
// worker to sleep.

import { fillLoginForm } from "./fill.js";
import { handleJob } from "./worker.js";
import { getConfig, setConfig, vaultFetch } from "./shared/config.js";

const WAIT_SECONDS = 25;
let polling = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function listTabs() {
  const [tabs, focused] = await Promise.all([
    chrome.tabs.query({}),
    chrome.windows.getLastFocused().catch(() => null),
  ]);
  return tabs.map((t) => ({
    id: t.id,
    url: t.url,
    active: t.active,
    focusedWindow: focused ? t.windowId === focused.id : false,
    lastAccessed: t.lastAccessed,
  }));
}

async function inject(tabId, creds, field) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId, allFrames: false },
    world: "ISOLATED",
    func: fillLoginForm,
    args: [creds, field],
  });
  return result?.result ?? { username: false, password: false };
}

async function runJob(cfg, job) {
  await handleJob(job, {
    listTabs,
    getTab: (id) => chrome.tabs.get(id).catch(() => null),
    inject,
    requestSecret: async (fillId, body) => {
      const res = await vaultFetch(cfg, `/ext/jobs/${encodeURIComponent(fillId)}/secret`, { method: "POST", body });
      return res.ok ? res.json() : null;
    },
    report: async (fillId, body) => {
      await vaultFetch(cfg, `/ext/jobs/${encodeURIComponent(fillId)}/result`, { method: "POST", body });
    },
  });
}

async function poll() {
  if (polling) return;
  polling = true;
  try {
    for (;;) {
      const cfg = await getConfig();
      if (!cfg.deviceToken) return;
      let res;
      try {
        res = await vaultFetch(cfg, `/ext/jobs?wait=${WAIT_SECONDS}`);
      } catch {
        await sleep(5000);
        continue;
      }
      if (res.status === 401) {
        // Revoked in Aurkyon: forget the token and stop.
        await setConfig({ deviceToken: null, status: "unpaired" });
        return;
      }
      if (res.status === 200) {
        const { job } = await res.json();
        try {
          await runJob(cfg, job);
        } catch {
          /* the vault times the job out on its own */
        }
        continue;
      }
      if (res.status !== 204) await sleep(5000);
    }
  } finally {
    polling = false;
  }
}

chrome.alarms.create("passh-poll", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "passh-poll") void poll();
});
chrome.runtime.onStartup.addListener(() => void poll());
chrome.runtime.onInstalled.addListener(() => void poll());
chrome.storage.onChanged.addListener((changes) => {
  if (changes.deviceToken?.newValue) void poll();
});
void poll();
