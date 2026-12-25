import assert from "node:assert/strict";
import { test } from "node:test";
import { compose } from "../src/brain/compose.ts";
import type { Song } from "../src/types.ts";

/** Stands in for the browser's own storage. */
class Store {
  [key: string]: unknown;
  getItem(key: string) { return this[key] ?? null; }
  setItem(key: string, value: string) { this[key] = value; }
  removeItem(key: string) { delete this[key]; }
}

// Stands in for the viewer's own space in Claude.
const docs = new Map<string, { text: string; updated: number }>(), writes: string[] = [];
let next = (_: object) => {};
let offline = false;
const reach = () => { if (offline) throw new Error("offline"); };
const answer = (fromCache = false) => next({ docs: fromCache ? [] : [...docs].map(([id, d]) => ({ id, data: () => d })), metadata: { fromCache } });
const space = {
  doc: (id: string) => ({
    set: async (d: { text: string; updated: number }) => { reach(); docs.set(id, d); writes.push(id); answer(); },
    delete: async () => { reach(); docs.delete(id); answer(); },
  }),
  onSnapshot: (fn: typeof next) => { next = fn; },
};
const rooms: Record<string, unknown> = { db: { collection: () => space }, user: { id: async () => "me" } };
for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(globalThis, name, { value: new Store(), configurable: true });
Object.assign(globalThis, { window: globalThis, claude: { use: async (name: string) => rooms[name] ?? null } });

/** Opens the page anew: a fresh shelf over the same storage. */
const open = async (visit: number) => (await import(`../src/app/shelf.ts?${visit}`)).shelf as (typeof import("../src/app/shelf.ts"))["shelf"];
const shelf = await open(1);
const settled = () => new Promise(setImmediate);
const put = (song: Song, updated: number) => docs.set(song.id, { text: JSON.stringify(song), updated });
const names = () => shelf.list.map((k) => k.song.name).sort();

test("what was saved and deleted before the account answers still gets there", async () => {
  const [kept, dropped, far] = [1, 2, 3].map((seed) => compose(seed));
  for (const song of [kept, dropped, far]) put(song, 1);
  shelf.save({ ...kept, name: "Newer" });
  shelf.remove(dropped.id);
  await shelf.connect();
  answer();
  await settled();
  assert.deepEqual(writes, [kept.id]);
  assert.match(docs.get(kept.id)?.text ?? "", /"Newer"/);
  assert.equal(docs.has(dropped.id), false);
  assert.deepEqual(names(), [far.name, "Newer"].sort());

  // An old copy from memory proves nothing. A fresh answer without a song means it was deleted elsewhere.
  answer(true);
  assert.equal(shelf.has(far.id), true);
  docs.delete(far.id);
  answer();
  assert.deepEqual(names(), ["Newer"]);
});

test("a version saved while another is on its way follows it", async () => {
  const song = compose(4);
  writes.length = 0;
  shelf.save(song);
  for (const t = Date.now(); Date.now() === t;); // the next one has to be newer
  shelf.save({ ...song, name: "Last" });
  assert.deepEqual(writes, [song.id]);
  await settled();
  assert.deepEqual(writes, [song.id, song.id]);
  assert.match(docs.get(song.id)?.text ?? "", /"Last"/);
});

test("a deletion waits for the account, also after a reload, unless the song was changed later elsewhere", async () => {
  const [gone, changed] = [5, 6].map((seed) => compose(seed));
  const before = await open(2);
  for (const song of [gone, changed]) {
    put(song, 1);
    before.save(song);
    before.remove(song.id);
  }
  put({ ...changed, name: "Changed elsewhere" }, Date.now() + 1000);

  const after = await open(3);
  await after.connect();
  offline = true;
  answer();
  await settled();
  assert.equal(docs.has(gone.id), true);
  assert.equal(after.has(gone.id), false);
  offline = false;
  answer();
  await settled();
  assert.equal(docs.has(gone.id), false);
  assert.equal(after.list.find((k) => k.song.id === changed.id)?.song.name, "Changed elsewhere");
  assert.equal(localStorage.getItem("isomer/gone"), "{}");
});

test("a song deleted or saved again while a write is on its way ends up as last asked", async () => {
  const song = compose(7);
  const last = await open(4);
  await last.connect();
  answer();
  last.save(song);
  last.remove(song.id);
  await settled();
  assert.equal(docs.has(song.id), false);
  last.save(song);
  await settled();
  last.remove(song.id);
  last.save(song);
  await settled();
  assert.equal(docs.has(song.id), true);
  assert.equal(last.has(song.id), true);
});

test("the open song is there again, also when the page is left right after a change", async () => {
  const [first, last] = [5, 6].map((seed) => compose(seed));
  shelf.keepNow(first);
  shelf.keepNow(last);
  assert.equal(localStorage.getItem("isomer/now"), null);
  shelf.settle();
  assert.equal((await open(9)).now?.id, last.id);
});

test("songs that were heard can be found again, as they were left", async () => {
  const [one, two] = [11, 12].map((seed) => compose(seed)), here = await open(10);
  here.leave(two);
  assert.equal(here.earlier.some((s) => s.id === two.id), false, "nobody heard it");
  here.remember(one);
  here.leave({ ...one, bpm: 99 });
  const later = await open(11);
  assert.equal(later.earlier[0].bpm, 99);
  later.save(later.earlier[0]);
  assert.equal(later.earlier.some((s) => s.id === one.id), false, "it is saved now");
  for (let seed = 20; seed < 60; seed++) later.remember(compose(seed));
  assert.equal((await open(12)).earlier.length, 20);
});

test("a reload goes on only with a song that was worked on in this tab", async () => {
  const song = compose(13), here = await open(13);
  here.keepNow(song);
  here.settle();
  assert.equal((await open(14)).atWork, false);
  here.touch(song);
  assert.equal((await open(15)).atWork, true);
  here.touch(null);
  assert.equal((await open(16)).atWork, false);
});
