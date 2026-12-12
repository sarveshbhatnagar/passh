import { describe, expect, it } from "vitest";
import { hostMatches, normalizeHost, pageHost, tabFitsJob } from "../src/shared/hosts.js";

describe("host rules", () => {
  it("normalises hosts and https URLs", () => {
    expect(normalizeHost("GitHub.com")).toBe("github.com");
    expect(normalizeHost("https://github.com/login")).toBe("github.com");
    expect(normalizeHost("http://github.com")).toBeNull();
    expect(normalizeHost("https://user:pw@github.com")).toBeNull();
    expect(normalizeHost("https://github.com:8443")).toBeNull();
    expect(normalizeHost("127.0.0.1")).toBeNull();
    expect(normalizeHost("localhost")).toBeNull();
  });

  it("only fills https pages", () => {
    expect(pageHost("https://www.github.com/login")).toBe("www.github.com");
    expect(pageHost("http://github.com/login")).toBeNull();
    expect(pageHost("file:///tmp/login.html")).toBeNull();
    expect(pageHost("not a url")).toBeNull();
  });

  it("matches exact hosts and the www twin, subdomains only when opted in", () => {
    expect(hostMatches("github.com", ["github.com"], false)).toBe(true);
    expect(hostMatches("www.github.com", ["github.com"], false)).toBe(true);
    expect(hostMatches("gist.github.com", ["github.com"], false)).toBe(false);
    expect(hostMatches("gist.github.com", ["github.com"], true)).toBe(true);
    expect(hostMatches("github.com.evil.io", ["github.com"], true)).toBe(false);
    expect(hostMatches("evilgithub.com", ["github.com"], true)).toBe(false);
  });

  it("needs both the login's hosts and the approved site", () => {
    const job = { hosts: ["github.com"], site: "github.com", matchSubdomains: false };
    expect(tabFitsJob("https://github.com/login", job)).toBe(true);
    expect(tabFitsJob("https://github-login.com/login", job)).toBe(false);
    expect(tabFitsJob("http://github.com/login", job)).toBe(false);
    expect(tabFitsJob("https://github.com/login", { ...job, site: "gitlab.com" })).toBe(false);
  });
});
