// Host rules: the anti-phishing check. Keep identical to the vault's copy
// (aurkyon packages/vault/src/hosts.ts); the vault checks again before it
// releases anything, so this copy only lets the extension refuse early.
//
//  - only https pages are filled;
//  - a page host matches a saved host exactly, or as its www. twin;
//  - subdomains match only when the login opts in;
//  - IPs, localhost, ports and URLs with credentials are refused.

const HOST_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** Bare lowercase host from a host or https URL, or null. */
export function normalizeHost(input) {
  let s = String(input ?? "").trim().toLowerCase();
  if (s === "") return null;
  if (s.includes("://")) {
    let url;
    try {
      url = new URL(s);
    } catch {
      return null;
    }
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    s = url.hostname;
  }
  s = s.replace(/\.$/, "");
  if (!HOST_RE.test(s)) return null;
  const tld = s.slice(s.lastIndexOf(".") + 1);
  if (/^[0-9]+$/.test(tld)) return null;
  return s;
}

/** Host of an https page URL, or null if the page must never be filled. */
export function pageHost(pageUrl) {
  let url;
  try {
    url = new URL(pageUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  return normalizeHost(url.hostname);
}

const stripWww = (h) => (h.startsWith("www.") ? h.slice(4) : h);

/** Does a normalised host match one of the saved hosts? */
export function hostMatches(host, hosts, matchSubdomains) {
  const bare = stripWww(host);
  for (const saved of hosts) {
    const s = stripWww(saved);
    if (bare === s) return true;
    if (matchSubdomains && bare.endsWith(`.${s}`)) return true;
  }
  return false;
}

/** A tab may be filled for a job only if its host matches the login and the approved site. */
export function tabFitsJob(tabUrl, job) {
  const host = pageHost(tabUrl);
  if (!host) return false;
  return (
    hostMatches(host, job.hosts, job.matchSubdomains) &&
    hostMatches(host, [job.site], job.matchSubdomains)
  );
}
