// Inside witch.audio: the decks follow the tempo and the beat of the open song,
// and a loop of a track can stay in the song.
import { onBeat, speedFor, type Grid } from "@repo/suite/beat";
import { BesideSong } from "@repo/suite/beside";
import type { Link, Tick } from "@repo/suite/link";
import type { Deck, DeckId } from "./deck";

const loopId = (deck: Deck, bars: number) => `${deck.id}${bars}`;

export class SongDecks {
  readonly synced: Record<DeckId, boolean> = { A: true, B: true };
  readonly beside: BesideSong;
  private busy = false;

  constructor(
    private link: Link,
    private decks: Deck[],
    private tell: () => void,
  ) {
    this.beside = new BesideSong(link, {
      from: "sigil-booth",
      waits: ({ id }) => decks.some((d) => id.startsWith(d.id) && d.playing),
      tell,
    });
    for (const deck of decks) {
      deck.plan = () => this.start(deck);
      deck.snap = (pos) => {
        const grid = this.grid(deck);
        return grid
          ? pos + (this.behind(deck, grid, pos) * 60) / grid.bpm
          : pos;
      };
      deck.on(() => {
        this.follow(deck);
        this.beside.cover();
      });
    }
  }

  /** The beats of a deck, when it follows the song. */
  private grid(deck: Deck): Grid | null {
    return this.synced[deck.id] && deck.bpm
      ? this.beside.grid(deck.bpm, deck.firstBeat)
      : null;
  }

  /** A deck starts on the next bar of the song, on a beat of its own. */
  private start(deck: Deck) {
    const grid = this.grid(deck);
    const at = grid && this.beside.nextBar;
    return at === null ? null : { at, pos: onBeat(grid!, deck.position()) };
  }

  private behind(deck: Deck, grid: Grid, pos: number): number {
    return deck.running ? this.beside.behind(grid, pos) : 0;
  }

  /** Keeps a deck on the beat. */
  private follow(deck: Deck): void {
    const grid = this.grid(deck);
    const { bpm, now } = this.beside;
    deck.setTempo(grid && bpm);
    deck.setSpeed(
      grid ? speedFor(bpm, grid, this.behind(deck, grid, deck.posAt(now))) : 1,
    );
  }

  /** What is worth a line at the top. */
  get news(): string {
    const { kept } = this.beside;
    if (!kept) return "";
    const deck = this.decks.find((d) => kept.id.startsWith(d.id));
    return deck?.playing
      ? `The loop starts when deck ${deck.id} stops`
      : "Your loop plays in the song";
  }

  tick(tick: Tick): void {
    this.beside.tick(tick);
    for (const deck of this.decks) this.follow(deck);
  }

  /** The song has changed, or started, or stopped. */
  changed(): void {
    this.beside.changed();
    for (const deck of this.decks) this.follow(deck);
  }

  setSync(deck: Deck, on: boolean): void {
    this.synced[deck.id] = on;
    this.follow(deck);
    this.tell();
  }

  isKept(deck: Deck, bars: number): boolean {
    return this.beside.kept?.id === loopId(deck, bars);
  }

  /** Puts the bars around the playhead into the song. The same button takes them out again. */
  async keep(deck: Deck, bars: number): Promise<void> {
    if (this.isKept(deck, bars)) {
      this.beside.takeOut();
      return this.tell();
    }
    if (!deck.bpm || this.busy) return;
    this.busy = true;
    try {
      const grid = this.beside.grid(deck.bpm, deck.firstBeat);
      const { id: song, bpm } = this.link.song;
      const beat = 60 / grid.bpm;
      // Where the track was when this bar of the song began. Without a song it is the nearest beat.
      const into = deck.running ? (this.beside.beat ?? 0) % 4 : 0;
      const from = onBeat(grid, deck.posAt(this.beside.now) - into * beat);
      const piece = await deck.cut(from, bars * 4 * beat);
      await this.beside.keep({
        id: loopId(deck, bars),
        song,
        name: deck.track?.name ?? "Loop",
        data: await this.atSpeed(piece, bpm / grid.bpm, (bars * 240) / bpm),
        bars,
      });
    } finally {
      this.busy = false;
      this.tell();
    }
  }

  /** A piece of a track, faster or slower. */
  private async atSpeed(
    { channels, rate }: Awaited<ReturnType<Deck["cut"]>>,
    speed: number,
    seconds: number,
  ): Promise<Float32Array<ArrayBuffer>> {
    const out = this.link.ac.sampleRate;
    const off = new OfflineAudioContext(1, Math.ceil(seconds * out), out);
    const buffer = off.createBuffer(channels.length, channels[0]!.length, rate);
    channels.forEach((c, i) => buffer.copyToChannel(c, i));
    const src = new AudioBufferSourceNode(off, { buffer, playbackRate: speed });
    src.connect(off.destination);
    src.start();
    return (await off.startRendering()).getChannelData(0);
  }
}
