// The function that runs in the page, injected with chrome.scripting into the
// extension's ISOLATED world: page scripts cannot see its variables, only the
// values it puts into the form, exactly as if a person had typed them.
//
// It must be self-contained (Chrome serialises its source), so it uses no
// imports and nothing from outer scope.

/**
 * Fill a sign-in form.
 * @param {{username?: string, password?: string}} creds
 * @param {"both"|"username"|"password"} field
 * @returns {{username: boolean, password: boolean}} which fields were filled
 */
export function fillLoginForm(creds, field) {
  const USER_HINT = /user|email|e-mail|login|account|identifier|phone|handle/i;
  const SKIP_HINT = /search|captcha|otp|code|token|coupon|promo|zip|postal|newsletter/i;

  const visible = (el) => {
    if (!el || el.disabled || el.readOnly || el.type === "hidden") return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = n.ownerDocument.defaultView.getComputedStyle(n);
      if (cs.display === "none" || cs.visibility === "hidden") return false;
      if (n.hidden) return false;
    }
    return true;
  };

  const hint = (el) =>
    [el.name, el.id, el.getAttribute("placeholder"), el.getAttribute("aria-label"), el.getAttribute("autocomplete")]
      .filter(Boolean)
      .join(" ");

  const inputs = Array.from(document.querySelectorAll("input")).filter(visible);
  const passwords = inputs.filter((el) => el.type === "password");
  // Prefer a current-password field over a new-password one.
  const password =
    passwords.find((el) => (el.getAttribute("autocomplete") || "").includes("current-password")) ||
    passwords.find((el) => !(el.getAttribute("autocomplete") || "").includes("new-password")) ||
    null;

  const textish = inputs.filter((el) => ["text", "email", "tel", ""].includes(el.type) && !SKIP_HINT.test(hint(el)));
  const score = (el) => {
    const ac = (el.getAttribute("autocomplete") || "").toLowerCase();
    if (ac.includes("username")) return 4;
    if (el.type === "email" || ac.includes("email")) return 3;
    if (USER_HINT.test(hint(el))) return 2;
    return 1;
  };
  let username = null;
  if (password) {
    // The closest user-ish field before the password field, in the same form if there is one.
    const scope = password.form ? textish.filter((el) => el.form === password.form) : textish;
    const before = scope.filter(
      (el) => el.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    username = before.sort((a, b) => score(b) - score(a) || (a.compareDocumentPosition(b) & 4 ? 1 : -1))[0] || null;
  } else {
    // Two-step sign-in: only the identifier is on the page.
    const best = textish.filter((el) => score(el) >= 2).sort((a, b) => score(b) - score(a));
    username = best[0] || null;
  }

  const setValue = (el, value) => {
    const proto = Object.getPrototypeOf(el);
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set ||
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    el.focus();
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur();
  };

  const done = { username: false, password: false };
  if ((field === "both" || field === "username") && username && typeof creds.username === "string") {
    setValue(username, creds.username);
    done.username = true;
  }
  if ((field === "both" || field === "password") && password && typeof creds.password === "string") {
    setValue(password, creds.password);
    done.password = true;
    // If a page script (a "show password" toggle, or an agent poking the DOM)
    // turns the filled field into plain text, clear it rather than show it.
    const guard = new MutationObserver(() => {
      if (password.type !== "password") {
        setValue(password, "");
        guard.disconnect();
      }
    });
    guard.observe(password, { attributes: true, attributeFilter: ["type"] });
    password.setAttribute("data-aurkyon-filled", "1");
  }
  return done;
}
