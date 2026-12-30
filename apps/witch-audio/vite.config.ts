import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

/** Changes to the source of Strudel's sound engine. The build stops when one no longer fits. */
const CHANGES: { file: string; find: string | RegExp; put: string }[] = [
  {
    // The browser's own shaper is far lighter on a phone than a worklet per voice.
    file: "helpers.mjs",
    find: /export const getDistortion = \(distort, postgain, algorithm\) => \{[\s\S]*?\n\};/,
    put: `export const getDistortion = (distort, postgain, algorithm) => {
  const ac = getAudioContext();
  const node = new WaveShaperNode(ac, { curve: distortionCurve(distort, postgain, algorithm), oversample: '2x' });
  return node;
};
const curves2 = new Map();
function distortionCurve(distort = 0, postgain = 1, algorithm = 0) {
  const key = Math.round(distort * 50) + ':' + Math.round(postgain * 50) + ':' + algorithm;
  let curve = curves2.get(key);
  if (!curve) {
    const fn = getDistortionAlgorithm(algorithm);
    const k = Math.expm1(Number(distort));
    curve = new Float32Array(2049);
    for (let i = 0; i < 2049; i++) curve[i] = postgain * fn(i / 1024 - 1, k);
    curves2.set(key, curve);
  }
  return curve;
}`,
  },
  {
    // Voices pass their filters on to later voices. One that rings out after a file export
    // has begun belongs to the live sound, and connecting it to the export would fail.
    file: "nodePools.mjs",
    find: "if (node != null && isNodeAlive(node)) {",
    put: "if (node != null && node.context === getAudioContext() && isNodeAlive(node)) {",
  },
  {
    file: "nodePools.mjs",
    find: "import { releaseAudioNode } from './helpers.mjs';",
    put: "import { releaseAudioNode } from './helpers.mjs';\nimport { getAudioContext } from './audioContext.mjs';",
  },
];

/** Uses superdough from source, with the changes above and with its worklets as a real file: embedded ones are blocked in some web views. */
function superdoughForPhones(): Plugin {
  return {
    name: "superdough-for-phones",
    enforce: "pre",
    resolveId(source, importer) {
      if (source.endsWith("?audioworklet")) return this.resolve(source.replace("?audioworklet", "?worker&url"), importer);
      return null;
    },
    transform(code, id) {
      // While developing, the path ends in "?v=…".
      const file = /superdough[\\/]([\w-]+\.mjs)$/.exec(id.split("?")[0])?.[1];
      const mine = CHANGES.filter((c) => c.file === file);
      if (!mine.length) return null;
      for (const { find, put } of mine) {
        if (typeof find === "string" ? !code.includes(find) : !find.test(code)) throw new Error(`superdough changed: look at CHANGES for ${file} in vite.config.ts`);
        code = code.replace(find, () => put);
      }
      return { code, map: null };
    },
  };
}

/** The page inside Claude: without the way to the plugins, which are pages of the website, and with a description for Claude's search. */
function insideClaude(): Plugin {
  const about = "witch.audio is a pocket music studio for phones, also called a DAW, groovebox or beat maker. It writes whole techno, house, UK garage, jungle, drum and bass, trance, amapiano, lofi and ambient songs, plays them with Strudel live code, and shows them like the head-up display of a cockpit: a glowing live picture with the song, its energy and its loudness floating on the glass. Type a wish such as dark dub techno without hats, change every note, mix, arrange and perform the song, edit its code, then save it as MP3, loops or MIDI.";
  return {
    name: "inside-claude",
    transformIndexHtml: {
      order: "pre",
      handler: (html) => html
        .replace(/\s*<a class="button round to-plugins".*?<\/a>/, "")
        .replace("</title>", `</title>\n    <meta name="claude:search" content="${about}" />`)
        .replace("<!doctype html>", "<!DOCTYPE html>"),
    },
  };
}

/** The license texts of everything the app is built from. The menu and the Plugins page link to it. */
const LICENSES = "licenses.txt";

/** Opens the license page. The AGPL asks that users are told their rights and where the source is; the menu only links here. */
const OWN_LICENSE = `# witch.audio

witch.audio is free software under the GNU Affero General Public License, version 3 or later, without any warranty.
You may use, change and share it under the same license.

Source code: https://github.com/rachel-nocode/witch-audio-lab

`;

/** Vite lists what the page itself imports. It does not see the fonts and what runs in a worker, so they are added here. */
function restOfLicenses(): Plugin {
  const missed = ["@breezystack/lamejs", "@fontsource/rajdhani", "@fontsource/share-tech-mono"];
  return {
    name: "rest-of-licenses",
    apply: "build",
    writeBundle({ dir = "dist" }) {
      const page = join(dir, LICENSES);
      writeFileSync(page, OWN_LICENSE + readFileSync(page, "utf8"));
      for (const name of missed) {
        const from = (file: string) => readFileSync(new URL(`./node_modules/${name}/${file}`, import.meta.url), "utf8");
        const { version, license } = JSON.parse(from("package.json"));
        appendFileSync(page, `\n---\n\n## ${name} - ${version} (${license})\n\n${from("LICENSE")}\n`);
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  // One code base, two homes: the directory site, and a self-contained Claude artifact.
  const artifact = mode === "artifact";
  return {
    base: artifact ? "./" : "/witch-audio/",
    plugins: [superdoughForPhones(), restOfLicenses(), artifact && insideClaude()],
    define: {
      __ARTIFACT__: JSON.stringify(artifact),
      "process.env.NODE_ENV": JSON.stringify(mode === "development" ? "development" : "production"),
    },
    resolve: {
      alias: [{ find: /^superdough$/, replacement: fileURLToPath(new URL("./node_modules/superdough/index.mjs", import.meta.url)) }],
      dedupe: ["@strudel/core", "@strudel/pattern"],
    },
    optimizeDeps: { exclude: ["superdough"] },
    worker: { format: "es" },
    build: {
      target: "safari16.4",
      license: { fileName: LICENSES },
      outDir: artifact ? "dist-artifact" : "dist",
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: 1500,
    },
  };
});
