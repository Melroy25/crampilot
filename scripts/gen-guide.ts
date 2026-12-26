// Generates docs/GUIDE.md from lib/guide.ts (same content as the in-app Guide page).
// Run: npm run guide
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FAQ, FEATURES, OVERVIEW, WORKFLOW } from "../lib/guide.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out: string[] = [];
out.push("# Study Workspace — User Guide", "");
out.push(`## ${OVERVIEW.title}`, "", OVERVIEW.summary, "");
OVERVIEW.highlights.forEach((h) => out.push(`- ${h}`));
out.push("", "## How it works", "");
WORKFLOW.forEach((w, i) => out.push(`${i + 1}. **${w.step}** (${w.where}) — ${w.detail}`));
out.push("");
for (const f of FEATURES) {
  out.push(`## ${f.title} (${f.category})`, "", f.summary, "");
  f.capabilities.forEach((c) => out.push(`- ${c}`));
  out.push("");
}
out.push("## Frequently asked questions", "");
FAQ.forEach((f) => out.push(`- **${f.q}** ${f.a}`));
out.push("");
writeFileSync(join(root, "docs/GUIDE.md"), out.join("\n"));
console.log("docs/GUIDE.md written");
