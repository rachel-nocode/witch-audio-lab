// Written grooves. Sixteen characters are one bar and "|" starts the next.
// Drums: digits are loudness, X an accent, a dot a rest.
// Bass and chords: letters or digits start a note and "-" holds it.
import type { Style } from "./styles.ts";

export const KICKS = {
  four: "9...9...9...9...",
  push: "9...9...9...9...|9...9...9...9..5",
  double: "9...9...9...9...|9...9...9..49...",
  drag: "9...9...9...9.4.",
  stumble: "9...9...9...9...|9...9...9...9..4|9...9...9...9...|9...9.4.9..49.5.",
  hard: "9...9...9...9...|9...9...9...9.77",
  tribal: "9..49...9..49...",
  electro: "9.....9...9.....|9..5..9...9.....",
  broken: "9.....9..9......|9.....9..9...5..",
  breaks: "9.9.......9.....|9.9....5..9..5..",
  step: "9.........9.....",
  step2: "9......5..9.....|9.....6...9.5...",
  dub: "9.....4...9.....",
  slow: "9.......6.......",
  half: "9...............|9.............4.",
  heart: "7..4............",
  heart2: "7..4....7..4....",
};

export const CLAPS = {
  two4: "....9.......9...",
  four: "............9...",
  push: "....9.......9...|....9.......9..5",
  double: "....9.......9...|....9.......9.6.",
  late: "....9.......9...|....9..4....9...",
  half: "........9.......",
  every: "8...8...8...8...",
  ghosts: "....9..3.2..9.3.",
  breaks: "....9..3.4..9...|....9..3.4.39..4",
  garage: "....9.......9...|....9..3....9.5.",
  rimsyn: "..6..5....6..5..",
  rimthree: "...6..6...6..6..",
  rimclave: "7..7..7...7..7..",
  rimdub: ".......7........|..........5..7..",
  rimsparse: "..........5.....|......4.........",
};

export const HATS = {
  sixteen: "3152315231523152",
  sixteen2: "4263426342634263",
  roll: "5353535353535353",
  gallop: "4.644.644.644.64",
  eights: "5.7.5.7.5.7.5.7.",
  off: "..7...7...7...7.",
  offghost: "..73..73..73..73",
  tick: "7...7...7...7...",
  skip: "..6..46...6.46..|..6..46...6..464",
  skip2: "6.54.65.6.54.65.",
  shuffle: "6..56..56..56..5",
  broken: "..5.5..5..5.5..5",
  minimal: "..6......46.....|..6......4..6...",
  sparse: "......5.........|..........4...3.",
  hop: "6.4.6.446.4.6.4.",
};

export const OPENS = {
  off: "..8...8...8...8.",
  one: "..........8.....",
  last: "..............8.",
  two: "......8.......8.",
  late: "..8...8...8...8.|..8...8...8..68.",
  skip: "..8.......8..5..",
};

export const RIDES = {
  eight: "7.5.7.5.7.5.7.5.",
  off: "..7...7...7...7.",
  quarter: "7...7...7...7...",
  three: "7..7..7..7..7.7.",
};

export const SHAKERS = {
  flow: "4264426442644264",
  gallop: "6.346.346.346.34",
  light: "3.5.3.5.3.5.3.5.",
  swing: "5.36.35.36.35.36",
};

/** Percussion as groups that fit into each other. */
export const PERC: Record<string, [voice: string, pattern: string][]> = {
  tumbao: [["congaslap", "....7.......7..."], ["congalo", "......57......57"], ["congahi", "..4.....4.4....."]],
  tumbao2: [["congahi", "..5..5....5..5.."], ["congalo", ".......6......67"]],
  bongos: [["bongohi", "5.33.35.5.33.35."], ["bongolo", "......6.......65"]],
  son: [["clave", "7..7..7...7.7..."]],
  rumba: [["clave808", "7..7...7..7.7..."]],
  bossa: [["wood", "7..7..7...7..7.."]],
  cascara: [["wood", "7.6.66.6.66.6.66"]],
  agogo: [["agogohi", "..6.6.....6.6..."], ["agogolo", "6......66......."]],
  bell: [["cowbell", "..6..6....6..6.."]],
  bell707: [["cowbell707", "6..6..6.6..6..6."]],
  toms: [["tomlo", "..........6...6."], ["tomhi", "......6.....5..."]],
  toms2: [["tommid", "...6..6........."], ["tomlo", "...........6..6."]],
  afro: [["conga808hi", "..6.6...6..6.6.."], ["conga808lo", "6......6..6....."], ["shakersmall", "4.644.644.644.64"]],
  talk: [["conga808lo", "...6....6.....6."], ["bongohi", "6..3..6...3.6..."]],
  tamb: [["tamb", "....7.......7..."]],
  tamb8: [["tamb78", "4.6.4.6.4.6.4.6."]],
  blocks: [["woodhi", "...6.....6...6.."], ["wood", "......6.....6..."]],
  metalhit: [["metal", "......6.........|...........5...."]],
  metalloop: [["metalhi", "...6..6.6..6..6."]],
  metalfar: [["metallow", "..........6.....|................"]],
  rims: [["rimperc", "...5..5..5..5.5."]],
  zaps: [["zap", ".......5......5."]],
  drips: [["drip", "......5.........|...........4...."]],
  blips: [["blip", "5..4..5..4..5.4."]],
};

/**
 * Bass lines as roles over the chord root: R root, O octave, F fifth, L fifth below,
 * S seventh below, V seventh above, T third, U fourth, E second. Small letters are soft.
 */
export const BASSES = {
  // techno
  offbeat: "..R...R...R...R.",
  offpush: "..R...R...R...RS",
  rolling: ".rRr.rRr.rRr.rRr",
  rolling2: ".rRr.rRr.rRr.rSr|.rRr.rRr.rRr.OrS",
  gallop: "..Rr..Rr..Rr..Rr",
  hypno: "R..r..R..r..R.S.",
  hypno2: "..R..R....R..R..|..R..R....R..RS.",
  stutter: "..R.r...R..r..S.",
  pulse: "RrrrRrrrRrrrRrrr",
  eights: "R.r.R.r.R.r.R.r.",
  motor: "..RR.R..R.RR.R..",
  halfnote: "R-------........",
  detroit1: "R..R...R..S...R.|R..R...R..F...O.",
  detroit2: "..R..O....R..S..",
  dubtechno: "R-----....r-....|R-----....S-r-..",
  minimal: "...R......R..r..|...R......R..S..",
  // house
  deep1: "R--...R..r.S-R..",
  deep2: "R-....r-R...S-..|R-....r-R..F-.S.",
  deep3: "..R-..R...R-.S.r",
  jack: "R..R..r...R.O...",
  chicago: "..R...R...R..RO.",
  chicago2: "R.R..R.O..R..S..",
  bounce: "..R..r.R..R..rO.",
  techhouse: "..Rr..Rr..Rr.O.S",
  techhouse2: "...R..R...rR..S.|...R..R...rR.OV.",
  walk: "R...r.O.F..r.S..|R...r.O.F..T.E..",
  octaves: "R.O.R.O.R.O.R.O.",
  octaves2: "R-.O..R.O-.O..S.",
  french: "R-.R..r.O..R..S.",
  garage1: "R..R....R..O..S-",
  garage2: "R-....R..r....O.|R-....R..F..S...",
  garage3: "..R-...R....R-O.",
  organ1: "R..O..R...S..R..",
  prog: "..RR..RR..RR..RR",
  afro1: "R..r..R..S-...R.|R..r..R..O-..F..",
  lofi: "R-----.r..F-....|R-----.r..S-..R.",
  // slow
  root: "R---------------",
  rootfifth: "R-----------F---",
  dub1: "R-----....R-S---",
  dub2: "..R---......F---|..R---....S---..",
  steps: "R-------....S---",
  heartbeat: "R-....r-........",
};

/** Chord rhythms. */
export const CHORDS = {
  hold: "",
  offbeat: "..8...8...8...8.",
  tresillo: "8..8..8.........",
  charleston: "8.....8.........",
  piano: "8..8..8...8..8..",
  piano2: "8..8.8..8..8.8..",
  piano3: "8--.8--.8-.8-.8-",
  skank: "..7...7...7...7-",
  deep: "8-----..8--.....",
  deep2: "..8--...6-....8-",
  deep3: "8--..6....8--...|8--..6.......8--",
  push: "......8-.....8--",
  garage: "8..8....8..8..8.",
  garage2: "..8..8....8..8..",
  long: "8-----------....",
  dub: "...8............",
  dub2: "......8.........",
  dub3: "...8......6.....",
  dub4: "...8............|..........7.....",
  single: "8...............",
  stab2: "8..6............|........8..6....",
  techno: "..8..8....8.....",
  techno2: "...8..8...8..8..",
  sync: "8..8..8..8..8..8|..8..8..8..8..8.",
  disco: "8.8.8.8.8.8.8.8.",
  disco2: "8--8--8-8--8--8-",
};

/** Rhythms that people ask for by name, and what each part plays then. Names of several words are tied together. */
export const FIGURES: Record<string, Partial<Style>> = {
  four_on_the_floor: { kick: "four" },
  quarter_note: { hats: "tick", open: "none", ride: 0, shaker: 0, clap: "every" },
  eighth_note: { hats: "eights", open: "none", ride: 0, shaker: 0, bass: "eights" },
  sixteenth_note: { hats: "sixteen*2 sixteen2", bass: "pulse*2 rolling" },
  backbeat: { clap: "two4" },
  offbeat: { hats: "off", open: "off", ride: 0, shaker: 0, bass: "offbeat*3 offpush", keys: "offbeat*2 skank" },
  rolling: { hats: "roll*2 gallop", bass: "rolling*3 rolling2*2 gallop" },
  galloping: { hats: "gallop", bass: "gallop*2 prog" },
  stuttering: { bass: "stutter" },
  walking: { bass: "walk" },
  octave_jumping: { bass: "octaves*2 octaves2" },
  one_note: { bass: "motor*2 prog offbeat" },
  broken: { kick: "broken*2 step2 step", clap: "two4 garage late", hats: "broken*2 skip hop" },
  breakbeat: { kick: "breaks", clap: "breaks*2 ghosts", hats: "eights hop broken" },
  half_time: { kick: "half slow", clap: "half" },
  ghost_note: { clap: "ghosts" },
  arpeggiated: { lead: "arp" },
};

/** Rhythm cells for melodies, one bar each. */
export const CELLS = [
  "8..8..8.........", "8.....8..8......", "..8..8....8.....", "8..8....8..8....", "8...8..8..8.....",
  "....8..8..8.....", "8..6..8...6.8...", "8.8..8....8.....", "..8.8...8.8.....", "8.....6.8.......",
  "8..8..8...8.8...", "8---....8-6-....", "8-------..8-6-..", "..8-....8-------", "8--8--8---------",
];
