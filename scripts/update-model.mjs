/* Copies a released spamml model into src/model. Run: node scripts/update-model.mjs v0.1.0 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const tag = process.argv[2];
if (!/^v\d+\.\d+\.\d+$/.test(tag ?? "")) throw new Error("Usage: node scripts/update-model.mjs v1.2.3");

const target = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "model");
const source = mkdtempSync(join(tmpdir(), "spamml-"));
try {
	execFileSync("git", ["clone", "--quiet", "--depth", "1", "--branch", tag, "https://github.com/coworkinc/spamml.git", source], { stdio: "inherit" });
	mkdirSync(target, { recursive: true });
	for (const file of ["dist/spam-model.js", "dist/spam-model.d.ts", "LICENSE", "LICENSE-APACHE-2.0", "NOTICE"]) copyFileSync(join(source, file), join(target, file.replace("dist/", "")));
	writeFileSync(join(target, "VERSION"), `${tag}\n`);
} finally {
	rmSync(source, { recursive: true, force: true });
}
