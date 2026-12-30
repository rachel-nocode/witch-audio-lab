import assert from "node:assert/strict";
import { test } from "node:test";
import { compose } from "../src/brain/compose.ts";
import { bestCut, firstPeak } from "../src/brain/form.ts";
import { STYLES } from "../src/brain/styles.ts";
import { placeAt } from "../src/engine/conductor.ts";

test("a clip is about 15 seconds long, leads into the peak and stays inside the song", () => {
  for (const style of Object.keys(STYLES)) for (const length of ["short", "normal", "long"] as const) {
    const song = compose(7, { style, length }), { sections, bpm } = song, { section, bar, bars } = bestCut(song, 15), peak = firstPeak(sections);
    const seconds = (bars * 240) / bpm, name = `${style} ${length}`;
    assert.ok(seconds > 10 && seconds < 20, `${name}: ${seconds} s`);
    assert.ok(section === peak || section === peak - 1, name);
    assert.ok(bar >= 0 && bar < sections[section].bars, name);
    const from = placeAt(song, section, true, bar), toPeak = placeAt(song, peak).cycle - from.cycle;
    assert.ok(toPeak >= 0 && toPeak <= bars / 2, name);
    assert.ok(from.cycle + bars <= sections.reduce((n, s) => n + s.bars, 0), name);
  }
});
