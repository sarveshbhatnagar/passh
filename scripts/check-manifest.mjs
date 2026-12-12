// Sanity checks run in CI: the manifest parses, every file it points to
// exists, and the permissions are exactly the ones this extension needs.
import { readFileSync, existsSync } from "node:fs";

const m = JSON.parse(readFileSync("manifest.json", "utf8"));
const fail = (msg) => {
  console.error(`manifest: ${msg}`);
  process.exitCode = 1;
};

if (m.manifest_version !== 3) fail("must be Manifest V3");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
if (m.version !== pkg.version) fail(`version ${m.version} differs from package.json ${pkg.version}`);

for (const f of [m.background?.service_worker, m.options_ui?.page, m.action?.default_popup]) {
  if (!f || !existsSync(f)) fail(`missing file ${f}`);
}

const allowed = ["storage", "scripting", "tabs", "alarms"];
for (const p of m.permissions ?? []) if (!allowed.includes(p)) fail(`unexpected permission ${p}`);
if (m.content_scripts) fail("no content scripts: the fill runs only for an approved job");
if (m.externally_connectable) fail("externally_connectable would let web pages talk to the extension");
if (m.web_accessible_resources) fail("no web accessible resources");

if (!process.exitCode) console.log("manifest ok");
