// What the extension does with one fill job, written against small
// interfaces so it can be tested without Chrome. background.js wires these to
// chrome.tabs, chrome.scripting and the vault.
//
// The login exists in this worker only between openBox() and the inject call,
// and is dropped right after. It is never logged, stored or sent anywhere but
// into the page's form fields.

import { tabFitsJob } from "./shared/hosts.js";
import { newKeyPair, openBox } from "./shared/seal.js";

/**
 * Pick the tab to fill: the active tab of the focused window if it fits,
 * otherwise the most recently used tab that fits. Never a tab that does not
 * pass the host rules.
 */
export function chooseTab(tabs, job) {
  const fits = tabs.filter((t) => t.url && tabFitsJob(t.url, job));
  if (fits.length === 0) return null;
  const page = (u) => {
    try {
      const x = new URL(u);
      return `${x.origin}${x.pathname}`;
    } catch {
      return null;
    }
  };
  const wanted = job.pageUrl ? page(job.pageUrl) : null;
  const rank = (t) =>
    (t.active && t.focusedWindow ? 4 : 0) + (t.active ? 2 : 0) + (wanted && page(t.url) === wanted ? 1 : 0);
  return fits.sort((a, b) => rank(b) - rank(a) || (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
}

/**
 * @param {object} job  from GET /ext/jobs
 * @param {object} deps
 * @param {() => Promise<Array<{id:number,url?:string,active?:boolean,focusedWindow?:boolean,lastAccessed?:number}>>} deps.listTabs
 * @param {(tabId:number) => Promise<{url?:string}|null>} deps.getTab
 * @param {(tabId:number, creds:object, field:string) => Promise<{username:boolean,password:boolean}>} deps.inject
 * @param {(fillId:string, body:object) => Promise<{box?:object}|null>} deps.requestSecret
 * @param {(fillId:string, body:object) => Promise<void>} deps.report
 * @returns {Promise<{ok:boolean, reason:string|null}>}
 */
export async function handleJob(job, deps) {
  const finish = async (ok, reason) => {
    try {
      await deps.report(job.fillId, { ok, reason });
    } catch {
      /* the vault times the job out on its own */
    }
    return { ok, reason };
  };

  if (Date.now() >= job.expiresAt) return finish(false, "timeout");
  const tab = chooseTab(await deps.listTabs(), job);
  if (!tab) return finish(false, "domain_mismatch");

  const keys = await newKeyPair();
  const res = await deps.requestSecret(job.fillId, { tab_url: tab.url, public_key: keys.publicKey });
  // A refusal is already recorded by the vault as the fill's result.
  if (!res || !res.box) return { ok: false, reason: "refused" };

  let creds = await openBox(keys.privateKey, res.box, job.fillId);
  try {
    // The tab may have navigated while we waited: check it again.
    const now = await deps.getTab(tab.id);
    if (!now || !now.url || !tabFitsJob(now.url, job)) return finish(false, "domain_mismatch");
    let filled;
    try {
      filled = await deps.inject(tab.id, creds, job.field);
    } catch {
      return finish(false, "fill_error");
    }
    const wanted =
      job.field === "username" ? filled.username : job.field === "password" ? filled.password : filled.username || filled.password;
    return finish(Boolean(wanted), wanted ? null : "no_fields");
  } finally {
    creds = null;
  }
}
