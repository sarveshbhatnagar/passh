// Packs the extension into dist/passh-<version>.zip for a release
// download. Loading the folder unpacked needs no build at all.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";

const { version } = JSON.parse(readFileSync("manifest.json", "utf8"));
mkdirSync("dist", { recursive: true });
const out = `dist/passh-${version}.zip`;
rmSync(out, { force: true });
execFileSync("zip", ["-r", "-X", out, "manifest.json", "src", "LICENSE", "-x", "*.DS_Store"], { stdio: "inherit" });
console.log(out);
