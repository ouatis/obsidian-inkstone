import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const project = path.join(here, "..");
const candidates = [
	path.join(os.homedir(), "Documents", "JARDIN"),
	"D:/JARDIN",
];
const defaultVault =
	candidates.find((dir) =>
		fs.existsSync(path.join(dir, ".obsidian", "appearance.json")),
	) ?? candidates[0];
const vault = process.argv[2] ?? process.env.QG_VAULT ?? process.env.JY_VAULT ?? defaultVault;

const manifestPath = path.join(project, "manifest.json");
if (!fs.existsSync(manifestPath)) {
	console.error("  MISSING manifest.json — run \"npm run build\" first");
	process.exit(1);
}
const { id } = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const dest = path.join(vault, ".obsidian", "plugins", id);

const FILES = ["main.js", "manifest.json", "styles.css"];

fs.mkdirSync(dest, { recursive: true });

let ok = true;
for (const f of FILES) {
	const from = path.join(project, f);
	if (!fs.existsSync(from)) {
		console.error(`  MISSING ${f} — run "npm run build" first`);
		ok = false;
		continue;
	}
	fs.copyFileSync(from, path.join(dest, f));
	const a = fs.readFileSync(from);
	const b = fs.readFileSync(path.join(dest, f));
	const same = a.equals(b);
	console.log(
		`  ${same ? "ok  " : "FAIL"} ${f}  ${(a.length / 1024).toFixed(1)}KB -> ${dest}`
	);
	if (!same) ok = false;
}

process.exit(ok ? 0 : 1);
