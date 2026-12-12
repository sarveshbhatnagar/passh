import { describe, expect, it, vi } from "vitest";
import { chooseTab, handleJob } from "../src/worker.js";

const job = (over = {}) => ({
  fillId: "fill_1",
  site: "github.com",
  hosts: ["github.com"],
  matchSubdomains: false,
  field: "both",
  pageUrl: "https://github.com/login",
  expiresAt: Date.now() + 60_000,
  ...over,
});

function deps(over = {}) {
  const tabs = over.tabs ?? [{ id: 1, url: "https://github.com/login", active: true, focusedWindow: true }];
  return {
    listTabs: vi.fn(async () => tabs),
    getTab: vi.fn(async (id) => tabs.find((t) => t.id === id) ?? null),
    inject: vi.fn(async () => ({ username: true, password: true })),
    requestSecret: vi.fn(async () => ({ box: { epk: "x", iv: "y", ct: "z" } })),
    report: vi.fn(async () => {}),
    ...over,
  };
}

vi.mock("../src/shared/seal.js", () => ({
  newKeyPair: async () => ({ privateKey: {}, publicKey: "PUB" }),
  openBox: async () => ({ username: "USERNAME", password: "PASSWORD" }),
}));

describe("chooseTab", () => {
  it("never picks a look-alike or plain-http tab", () => {
    const tabs = [
      { id: 1, url: "https://github-login.com/login", active: true, focusedWindow: true },
      { id: 2, url: "http://github.com/login" },
    ];
    expect(chooseTab(tabs, job())).toBeNull();
  });

  it("prefers the focused active tab, then the page the agent named", () => {
    const tabs = [
      { id: 1, url: "https://github.com/", lastAccessed: 5 },
      { id: 2, url: "https://github.com/login", lastAccessed: 1 },
      { id: 3, url: "https://github.com/settings", active: true, focusedWindow: true },
    ];
    expect(chooseTab(tabs, job()).id).toBe(3);
    expect(chooseTab(tabs.slice(0, 2), job()).id).toBe(2);
  });
});

describe("handleJob", () => {
  it("fills the matching tab and reports success", async () => {
    const d = deps();
    expect(await handleJob(job(), d)).toEqual({ ok: true, reason: null });
    expect(d.requestSecret).toHaveBeenCalledWith("fill_1", { tab_url: "https://github.com/login", public_key: "PUB" });
    expect(d.inject).toHaveBeenCalledWith(1, { username: "USERNAME", password: "PASSWORD" }, "both");
    expect(d.report).toHaveBeenCalledWith("fill_1", { ok: true, reason: null });
  });

  it("never reports the login back to the vault", async () => {
    const d = deps();
    await handleJob(job(), d);
    expect(JSON.stringify(d.report.mock.calls)).not.toMatch(/USERNAME|PASSWORD/);
  });

  it("asks for nothing when no tab fits", async () => {
    const d = deps({ tabs: [{ id: 1, url: "https://evil.example/login", active: true }] });
    expect(await handleJob(job(), d)).toEqual({ ok: false, reason: "domain_mismatch" });
    expect(d.requestSecret).not.toHaveBeenCalled();
  });

  it("does not fill a tab that navigated away after the release", async () => {
    const d = deps({ getTab: vi.fn(async () => ({ url: "https://evil.example/login" })) });
    expect(await handleJob(job(), d)).toEqual({ ok: false, reason: "domain_mismatch" });
    expect(d.inject).not.toHaveBeenCalled();
  });

  it("stops when the vault refuses the release", async () => {
    const d = deps({ requestSecret: vi.fn(async () => null) });
    expect((await handleJob(job(), d)).ok).toBe(false);
    expect(d.inject).not.toHaveBeenCalled();
  });

  it("reports an expired job without asking for the login", async () => {
    const d = deps();
    expect(await handleJob(job({ expiresAt: Date.now() - 1 }), d)).toEqual({ ok: false, reason: "timeout" });
    expect(d.requestSecret).not.toHaveBeenCalled();
  });

  it("reports no_fields when the page has no sign-in form", async () => {
    const d = deps({ inject: vi.fn(async () => ({ username: false, password: false })) });
    expect(await handleJob(job(), d)).toEqual({ ok: false, reason: "no_fields" });
  });
});
