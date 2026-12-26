export type CategoryId = "synth" | "drum" | "fx" | "tool";

export const STATUSES = ["Idea", "Sketch", "Prototype", "Shipped"] as const;
export type Status = (typeof STATUSES)[number];

export interface Category {
  id: CategoryId;
  label: string;
  /** Color of the lamp on the card. */
  color: string;
}

export interface Tool {
  id: string;
  name: string;
  category: CategoryId;
  status: Status;
  engine: string;
  blurb: string;
  soundsLike: string[];
  /** Where the plugin opens, when it is built. */
  href?: string;
  /** It can play along with the open song inside the DAW. */
  joins?: boolean;
}

export const CATEGORIES: Category[] = [
  { id: "synth", label: "Synths", color: "var(--light)" },
  { id: "drum", label: "Drums", color: "var(--hot)" },
  { id: "fx", label: "Effects", color: "var(--warm)" },
  { id: "tool", label: "Tools", color: "var(--ink)" },
];

export function categoryOf(id: CategoryId): Category {
  return CATEGORIES.find((c) => c.id === id)!;
}

/** Progress along Idea → Shipped, as a CSS width. */
export function statusProgress(status: Status): string {
  return ["12%", "38%", "66%", "100%"][STATUSES.indexOf(status)]!;
}

// Every plugin built in this repo. The DAW is not one of them: it is the home page. Add one here when it lands in apps/.
export const TOOLS: Tool[] = [
  {
    id: "practice-room",
    name: "Practice Room",
    category: "tool",
    status: "Prototype",
    engine: "Drum split + time stretch",
    blurb:
      "Play along to any song with the drums pulled out. Slow it down, loop a bar, keep the click.",
    soundsLike: ["Practice", "Drums", "Click"],
    href: "/practice-room",
    joins: true,
  },
  {
    id: "found",
    name: "found fs-1",
    category: "drum",
    status: "Prototype",
    engine: "Hit chopper + sampler + arp",
    blurb:
      "Record street sounds and every hit becomes a pad. Sequence them, arp them, and perform live transitions.",
    soundsLike: ["Foley", "Sampler", "Arp"],
    href: "/found",
    joins: true,
  },
  {
    id: "veritas-8",
    name: "Veritas-8",
    category: "synth",
    status: "Prototype",
    engine: "8-voice subtractive + test bench",
    blurb:
      "An eight-voice synth that proves its sound live. Watch the spectrum, scope and filter as you play.",
    soundsLike: ["Bass", "Pads", "Leads"],
    href: "/veritas-8",
    joins: true,
  },
  {
    id: "ghost-choir",
    name: "Ghost Choir",
    category: "synth",
    status: "Prototype",
    engine: "Formant voices that know the chords",
    blurb:
      "Slide your fingers and a choir of ghosts sings. The voices move along with the chords of your song, and what you sing stays in it.",
    soundsLike: ["Choir", "Oohs and aahs", "Pads"],
    href: "/ghost-choir",
    joins: true,
  },
  {
    id: "hex-pad",
    name: "Hex Pad",
    category: "fx",
    status: "Prototype",
    engine: "Eight twists per part, on the beat",
    blurb:
      "Bend the parts of your song in time: stutters, reverses, echoes and more. Hold a pad and the move stays in the song, or let it change things up by itself.",
    soundsLike: ["Stutters", "Fills", "Variation"],
    href: "/hex-pad",
    joins: true,
  },
  {
    id: "sigil-booth",
    name: "Sigil Booth",
    category: "tool",
    status: "Sketch",
    engine: "Two decks + tempo finder + FX pads",
    blurb:
      "A candlelit two-deck DJ booth. Play two tracks together and spice the switch with echo, wash, flange and crush pads.",
    soundsLike: ["Mixing", "Beatmatching", "Live sets"],
    href: "/sigil-booth",
  },
];
