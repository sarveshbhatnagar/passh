// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { fillLoginForm } from "../src/fill.js";

const creds = { username: "ada@example.com", password: "s3cret" };
const $ = (sel) => document.querySelector(sel);

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("fillLoginForm", () => {
  it("fills a normal sign-in form and fires input events", () => {
    document.body.innerHTML = `
      <form><input name="q" placeholder="Search">
      <input id="u" name="login" type="text"><input id="p" type="password" autocomplete="current-password"></form>`;
    let events = 0;
    $("#u").addEventListener("input", () => events++);
    expect(fillLoginForm(creds, "both")).toEqual({ username: true, password: true });
    expect($("#u").value).toBe("ada@example.com");
    expect($("#p").value).toBe("s3cret");
    expect($("input[name=q]").value).toBe("");
    expect(events).toBe(1);
  });

  it("prefers current-password over new-password", () => {
    document.body.innerHTML = `<input type="email" id="u">
      <input type="password" id="new" autocomplete="new-password">
      <input type="password" id="cur" autocomplete="current-password">`;
    fillLoginForm(creds, "both");
    expect($("#cur").value).toBe("s3cret");
    expect($("#new").value).toBe("");
  });

  it("skips hidden fields", () => {
    document.body.innerHTML = `<div style="display:none"><input type="password" id="trap"></div>
      <input type="email" id="u"><input type="password" id="p">`;
    fillLoginForm(creds, "both");
    expect($("#trap").value).toBe("");
    expect($("#p").value).toBe("s3cret");
  });

  it("fills only the identifier on the first step of a two-step sign-in", () => {
    document.body.innerHTML = `<input type="email" id="u" autocomplete="username">`;
    expect(fillLoginForm(creds, "both")).toEqual({ username: true, password: false });
    expect($("#u").value).toBe("ada@example.com");
  });

  it("fills only the field asked for", () => {
    document.body.innerHTML = `<input type="email" id="u"><input type="password" id="p">`;
    expect(fillLoginForm(creds, "password")).toEqual({ username: false, password: true });
    expect($("#u").value).toBe("");
  });

  it("clears the password if a script turns the field into plain text", async () => {
    document.body.innerHTML = `<input type="email"><input type="password" id="p">`;
    fillLoginForm(creds, "both");
    $("#p").type = "text";
    await new Promise((r) => setTimeout(r, 0));
    expect($("#p").value).toBe("");
  });

  it("reports nothing filled on a page without a form", () => {
    document.body.innerHTML = `<p>hello</p>`;
    expect(fillLoginForm(creds, "both")).toEqual({ username: false, password: false });
  });
});
