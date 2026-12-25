// Measures every voice and rewrites src/brain/levels.ts so each sits at its place in the mix.
// Start the dev server first, then: node tools/levels.mjs [filter]
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";

const { chromium } = createRequire(import.meta.url)("playwright");
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
const url = "http://localhost:3004/witch-audio/";
const file = new URL("../src/brain/levels.ts", import.meta.url);

const browser = await chromium.launch();
const open = async () => {
  const page = await (await browser.newContext()).newPage();
  page.on("pageerror", (e) => console.log("error:", String(e.stack ?? e).slice(0, 300)));
  await page.goto(url);
  return page;
};
const first = await open();
const { ids, levels } = await first.evaluate(async () => ({
  ids: Object.keys((await import("/witch-audio/src/brain/voices.ts")).VOICES),
  levels: (await import("/witch-audio/src/brain/levels.ts")).LEVELS,
}));
const list = ids.filter((id) => !only || only.test(id));
const next = { ...levels };
await Promise.all([first, await open(), await open()].map(async (page, j, all) => {
  for (let k = j; k < list.length; k += all.length) {
    const id = list[k];
    const r = await page.evaluate(async (id) => (await import("/witch-audio/tools/probe.ts")).probe(id), id).catch((e) => ({ error: String(e).slice(0, 200) }));
    if (r.error || r.loud < -80) {
      console.log(id, r.error ?? "is silent");
      continue;
    }
    next[id] = Math.round(((levels[id] ?? 0) + r.change) * 10) / 10;
    console.log(id.padEnd(14), "loudness", r.loud.toFixed(1), "peak", r.peak.toFixed(1), "→", next[id], "dB");
  }
}));
await browser.close();
const body = ids.filter((id) => next[id] !== undefined).map((id) => `  ${id}: ${next[id]},`).join("\n");
writeFileSync(file, `${readFileSync(file, "utf8").split("export const")[0]}export const LEVELS: Record<string, number> = {\n${body}\n};\n`);
