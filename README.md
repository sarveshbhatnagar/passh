# Passh

Passh is the Aurkyon Logins browser extension: a Chrome extension (Manifest V3) that lets an AI agent sign in to websites
through [Aurkyon](https://aurkyon.com) **without the agent ever seeing the
username or password**.

The agent asks Aurkyon's `vault` tools for a login. You approve it on the
Logins page in Aurkyon. When the agent then asks for a fill, the vault hands
the login to this extension, sealed to a one-time key, and the extension types
it straight into the sign-in form of the approved site. The MCP response the
agent gets back says only `filled` or why it failed.

## Install (load unpacked)

There is no build step and no Chrome Web Store listing. You load the folder
straight from git.

1. `git clone https://github.com/sarveshbhatnagar/passh`.
2. Open `chrome://extensions`, turn on **Developer mode**, click
   **Load unpacked** and pick the cloned folder.
3. Open the extension's options (click its icon). Enter the vault URL, a
   pairing code from the Logins page in Aurkyon, and a name for this browser,
   then press **Pair this browser**.

To update, `git pull` and press the reload button on the extension's card.

### Agent browsers (Playwright, Puppeteer)

Load the extension into the browser your agent drives:

```js
import { chromium } from "playwright";

const context = await chromium.launchPersistentContext("/path/to/agent-profile", {
  headless: false, // or channel: "chromium" with the new headless mode
  args: [
    "--disable-extensions-except=/path/to/passh",
    "--load-extension=/path/to/passh",
  ],
});
```

Pair once in that profile (open the options page in it), and keep the
profile folder: the pairing is stored there.

## How a fill works

1. The service worker long-polls `GET /ext/jobs` on the vault.
2. For a job, it picks a tab whose URL is **https** and whose host matches both
   the saved login's hosts and the site you approved (exact host or its `www.`
   twin; subdomains only if that login allows them). Look-alike domains never
   match.
3. It makes a fresh P-256 key pair (private key not extractable) and sends the
   public key with the tab's URL to `POST /ext/jobs/:id/secret`. The vault
   checks the URL again and releases the login once, sealed with
   ECDH + HKDF-SHA256 + AES-256-GCM.
4. It re-checks the tab's URL, injects a self-contained fill function into the
   page's isolated world, then drops the login and reports `ok` or a reason
   code to `POST /ext/jobs/:id/result`. The report never contains the login.

## Security notes

- Approvals, the host rules and the once-only release are enforced by the
  vault. The extension checks too, so it can refuse early, but it is not the
  only check.
- The extension has no content scripts and nothing a web page can message.
  It runs code in a page only for an approved job.
- If a page turns the filled password field into plain text (a "show
  password" toggle or a script), the extension clears the field.
- **Run the agent's own code apart from the browser.** Anything that can run
  JavaScript in the signed-in page, or read the browser profile, can read a
  filled field. Don't give the agent a tool that evaluates arbitrary script in
  the page or reads `inputValue` of password fields.
- Unpair a browser on the Logins page in Aurkyon to cut it off at once. The
  extension forgets its token the next time the vault refuses it.

## Development

```sh
npm ci
npm run check   # manifest sanity checks
npm test        # vitest (jsdom for the fill function)
npm run zip     # dist/passh-<version>.zip for a release download
```

`src/shared/hosts.js` and `src/shared/seal.js` mirror the vault's
`packages/vault/src/hosts.ts` and `crypto.ts` in the `aurkyon` repository.
Change them together.

## License

MIT, see [LICENSE](LICENSE).
