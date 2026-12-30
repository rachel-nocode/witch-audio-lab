// What makes each style sound like itself. Lists are weighted: "four*6 push*2" picks
// four three times as often as push.
import { GENRE_NAMES } from "../types.ts";
import type { Genre, Macros, TrackId } from "../types.ts";

export interface Style {
  genre: Genre;
  name: string;
  /** One line for the picker. */
  blurb: string;
  bpm: [number, number];
  /** How late every second sixteenth is, as a share of a sixteenth. */
  swing: [number, number];
  scales: string;
  chords: string;
  kick: string;
  kickSound: string;
  clap: string;
  clapSound: string;
  hats: string;
  hatKit: string;
  open: string;
  ride: number;
  shaker: number;
  perc: string;
  bass: string;
  bassSound: string;
  keys: string;
  keySound: string;
  lead: string;
  leadSound: string;
  air: string;
  form: string;
  /** Kick pushes the rest down: depth and length in beats. */
  pump: [number, number];
  space: { room: number; hall: number; tone: number; shimmer: number };
  /** Where the feel sliders sit when they are centred. */
  feel: Macros;
  /** Level changes against the default balance, in dB. */
  mix?: Partial<Record<TrackId, number>>;
  /** Notes in a chord. */
  voices: number;
  /** Words that point to this style in a typed wish. An underscore keeps a phrase together. */
  words: string;
}

const feel = (energy: number, mood: number, density: number, groove: number, space: number, grit: number, weird: number): Macros => ({ energy, mood, density, groove, space, grit, weird });

export const STYLES: Record<string, Style> = {
  // ================================================================ techno
  peak: {
    genre: "techno", name: "Peak time", blurb: "Big room pressure, 909s and a wide stab",
    bpm: [132, 138], swing: [0, 0.05], scales: "minor*5 phrygian*3 harmonic", chords: "still*3 onefour*2 neaplong*2 epic*2 planedup*2 onesix",
    kick: "four*6 push*2 hard double", kickSound: "k909driven*4 krumble*3 k909", clap: "two4*5 four*2 push*2", clapSound: "cp909*4 cp909big*2 sd909snap",
    hats: "sixteen*2 offghost*2 roll gallop", hatKit: "909*5 606", open: "off*6 late*2", ride: 0.7, shaker: 0.15,
    perc: "euclid*4 toms*2 metalloop rims*2 metalhit", bass: "rolling*4 rolling2*2 offbeat*3 gallop*2 pulse", bassSound: "roller*3 rumbler*3 picked*2 fmbass",
    keys: "techno*3 techno2*2 stab2*2 single sync", keySound: "stab*4 rave*2 hollowstab", lead: "seq*5 motif*2 acid", leadSound: "sawpluck*3 hollow*2 trance*2 acidlead",
    air: "space hum airstrings*2", form: "club*4 double*3 tunnel", pump: [0.72, 0.85], space: { room: 0.9, hall: 4.2, tone: 5200, shimmer: 0 },
    feel: feel(0.82, 0.35, 0.6, 0.35, 0.42, 0.6, 0.2), voices: 4, words: "peak big_room festival driving main_stage pumping banger stadium anthemic hardgroove drumcode chemical_brothers carl_cox adam_beyer charlotte_de_witte amelie_lens",
  },
  hypnotic: {
    genre: "techno", name: "Hypnotic", blurb: "Small loops that slide against each other",
    bpm: [128, 134], swing: [0.02, 0.1], scales: "minor*4 phrygian*4 locrian dorian", chords: "still*5 stillnine*2 power*2 planedup",
    kick: "four*8 push", kickSound: "krumble*4 k909*2 k909tight*2 krumble2", clap: "none*3 four*2 rimsyn*2 rimthree*2", clapSound: "rim909*3 rim808*2 cp909dry",
    hats: "sixteen*3 offghost*2 minimal*2 broken", hatKit: "909*3 606*2 808", open: "off*4 two one", ride: 0.4, shaker: 0.3,
    perc: "euclid*6 poly*5 metalloop*2 blips glitch*2 rims", bass: "rolling*4 hypno*3 hypno2*3 pulse", bassSound: "rumbler*5 picked*2 sub*2 round",
    keys: "none*3 dub*2 dub3*2 techno", keySound: "dubchord*3 hollowstab*2 stab", lead: "seq*9 bells", leadSound: "bleep*4 fmwood*3 softpluck*2 hollow",
    air: "space*3 airbowed*2 hum wind", form: "tunnel*5 slow*2", pump: [0.6, 0.8], space: { room: 1.1, hall: 5.5, tone: 4600, shimmer: 0 },
    feel: feel(0.62, 0.28, 0.55, 0.45, 0.55, 0.42, 0.55), mix: { keys: 2 }, voices: 3, words: "hypnotic trippy deep mental loopy tunnel trance-like polymeter polyrhythm warehouse berghain underground afterhours birmingham jeff_mills robert_hood ben_klock marcel_dettmann nina_kraviz",
  },
  acid: {
    genre: "techno", name: "Acid", blurb: "A squelching 303 line in charge",
    bpm: [130, 138], swing: [0.02, 0.12], scales: "phrygian*4 minor*4 mixolydian", chords: "still*5 power*3 neaplong",
    kick: "four*6 double*2 push*2", kickSound: "k909*4 k909driven*3 k606", clap: "two4*5 push*2 double", clapSound: "cp909*4 sd909*2 cp808 sd606",
    hats: "sixteen*3 eights*2 offghost*2", hatKit: "909*4 606*4", open: "off*6 late*2", ride: 0.35, shaker: 0.2,
    perc: "euclid*3 bell*2 rims*2 toms*2 bell707", bass: "acid*9 offbeat", bassSound: "acid*3 acidsq*2",
    keys: "none*6 dub2 stab2", keySound: "stab*2 rave", lead: "none*3 acid*3 seq*2", leadSound: "acidlead*4 bleep",
    air: "space*2 hum radio", form: "club*4 tunnel*3", pump: [0.5, 0.6], space: { room: 0.8, hall: 3.2, tone: 5600, shimmer: 0 },
    feel: feel(0.74, 0.42, 0.55, 0.45, 0.32, 0.62, 0.35), mix: { bass: 1.5, lead: -1 }, voices: 3, words: "acid 303 squelch squelchy tb303 chicago rave psychedelic phuture",
  },
  dub: {
    genre: "techno", name: "Dub techno", blurb: "One chord dissolving in echo and tape",
    bpm: [118, 126], swing: [0.02, 0.12], scales: "minor*5 dorian*3", chords: "stillnine*4 still*2 onefournine*2 planed",
    kick: "four*8", kickSound: "kdeep*5 k909tight*2 k808tight", clap: "none*2 rimdub*4 rimsparse*2 two4", clapSound: "rimdub*5 cpdub*2",
    hats: "offghost*2 minimal*3 sixteen*2 off", hatKit: "808*3 606*2 noise*2", open: "off*3 one*2 none", ride: 0.1, shaker: 0.35,
    perc: "drips*3 glitch*3 blocks metalfar*2 none*2", bass: "dubtechno*4 dub1*3 halfnote*2 heartbeat", bassSound: "dubsub*5 sub*3",
    keys: "dub*4 dub2*3 dub3*3 dub4*3", keySound: "dubchord*5 dubchordlong*4", lead: "none*5 bells*2 seq", leadSound: "fmbell*2 glasslead bleep",
    air: "vinyl*3 rain*2 space*2 hum airbowed", form: "slow*5 tunnel*2", pump: [0.45, 0.9], space: { room: 1.6, hall: 7, tone: 3600, shimmer: 0 },
    feel: feel(0.42, 0.34, 0.36, 0.4, 0.82, 0.3, 0.35), mix: { clap: 1, hats: -1, perc: 1, keys: 3.5 }, voices: 4, words: "dub dubby basic_channel deepchord maurizio echo echoes smoky submerged underwater berlin tape",
  },
  melodic: {
    genre: "techno", name: "Melodic", blurb: "Long arpeggios and chords that reach up",
    bpm: [120, 126], swing: [0, 0.05], scales: "minor*7 harmonic dorian", chords: "epic*4 lift*3 yearn*3 fall*3 epicshort*2",
    kick: "four*8 push", kickSound: "k909*3 k909long*2 k909tight*2", clap: "two4*6 four*2", clapSound: "cp909*3 cp808*2 cplinn",
    hats: "offghost*3 sixteen*3 gallop", hatKit: "909*4 606*2", open: "off*7", ride: 0.45, shaker: 0.5,
    perc: "euclid*3 rims*2 blocks toms", bass: "prog*4 rolling*3 offbeat*2 octaves", bassSound: "analog*3 reese*3 roller*3",
    keys: "hold*6 long push", keySound: "haze*4 strings*2 stringslow*2 warm*2", lead: "arp*7 motif*5", leadSound: "trance*4 sawpluck*3 softpluck*2 hollow fmbell",
    air: "airstrings*3 airchoir*2 airhalo*2", form: "journey*5 club*2", pump: [0.7, 0.95], space: { room: 1.2, hall: 5.5, tone: 5600, shimmer: 0.1 },
    feel: feel(0.66, 0.48, 0.55, 0.3, 0.62, 0.32, 0.18), mix: { keys: 1, lead: 1.5 }, voices: 4, words: "melodic emotional afterlife epic cinematic arpeggio arp uplifting euphoric sunrise dreamy tale_of_us anyma bicep jon_hopkins",
  },
  hard: {
    genre: "techno", name: "Hard", blurb: "Fast, distorted and rude",
    bpm: [142, 152], swing: [0, 0.04], scales: "phrygian*4 minor*4 locrian harmonic", chords: "power*4 neapolitan*3 still*2 planedup*2",
    kick: "four*5 hard*3 push*2", kickSound: "k909hard*5 k909driven*2", clap: "two4*4 four*2 double*2", clapSound: "cp909big*3 sd909big*3 cp909",
    hats: "off*4 offghost*2 roll", hatKit: "909*6", open: "off*8", ride: 0.7, shaker: 0,
    perc: "euclid*3 metalloop*3 metalhit*2 toms2*2 zaps", bass: "gallop*3 rolling*4 offbeat*3", bassSound: "rumbler*4 picked*2 fmdonk*2 roller",
    keys: "stab2*3 techno*2 sync*2 single", keySound: "rave*6 stab", lead: "seq*4 motif*2 acid*3", leadSound: "hoover*3 acidlead*4 sawpluck",
    air: "radio space*2 wind", form: "double*4 club*3", pump: [0.75, 0.7], space: { room: 0.8, hall: 3.4, tone: 5000, shimmer: 0 },
    feel: feel(0.95, 0.24, 0.62, 0.22, 0.34, 0.85, 0.28), voices: 3, words: "hard industrial distorted brutal schranz gabber hardcore hardstyle ebm rave neo-rave aggressive heavy angry sara_landry",
  },
  minimal: {
    genre: "techno", name: "Minimal", blurb: "Dry clicks, tiny edits, lots of room",
    bpm: [124, 129], swing: [0.08, 0.2], scales: "minor*4 dorian*3 phrygian", chords: "still*4 stillnine*2 onefour",
    kick: "four*7 drag*2", kickSound: "k909tight*4 k606*2 k78*2 kdeep", clap: "four*2 rimthree*2 two4*3 rimsyn", clapSound: "rim808*2 sd78*2 cp909dry*2 rimlinn",
    hats: "minimal*4 broken*3 skip2*2 offghost", hatKit: "78*3 606*2 808*2 noise*2", open: "one*3 off*2 two*2 skip", ride: 0.08, shaker: 0.35,
    perc: "glitch*7 euclid*3 blips*2 blocks*3 drips*2 talk", bass: "minimal*5 stutter*3 hypno2*2", bassSound: "round*3 fmdonk*4 sub*2 picked",
    keys: "none*3 dub2*2 dub3 techno", keySound: "hollowstab*4 dubchord rhodesdark", lead: "seq*5 bells*2 none*2", leadSound: "fmwood*4 bleep*3 marimba",
    air: "vinyl*2 hum*2 space radio", form: "tunnel*5", pump: [0.4, 0.6], space: { room: 0.6, hall: 3, tone: 5600, shimmer: 0 },
    feel: feel(0.5, 0.42, 0.42, 0.66, 0.3, 0.25, 0.6), mix: { perc: 2 }, voices: 3, words: "minimal minimalistic microhouse rominimal romanian clicks glitch glitchy stripped ricardo_villalobos richie_hawtin plastikman perlon dry",
  },
  detroit: {
    genre: "techno", name: "Detroit", blurb: "Machine soul: strings over electro drums",
    bpm: [124, 134], swing: [0.03, 0.14], scales: "minor*4 dorian*5", chords: "planed*4 planed3*4 planed5*3 onefournine*2 dorianlift*2",
    kick: "four*5 electro*3 double*2", kickSound: "k909*4 k808tight*2 k707", clap: "two4*5 ghosts late*2", clapSound: "cp808*2 sd909*2 cp909*3 sd707",
    hats: "sixteen2*3 eights*2 gallop*2", hatKit: "909*4 808*2 707", open: "off*5 late*2", ride: 0.5, shaker: 0.2,
    perc: "euclid*2 bell*2 toms*2 blocks tumbao2", bass: "detroit1*4 detroit2*4 octaves chicago2", bassSound: "detroit*4 fmbass*3 analog*2",
    keys: "sync*2 techno*3 push*2 long*2 garage", keySound: "strings*5 stab*3 organ90", lead: "motif*5 arp*2 seq*2", leadSound: "fmbell*3 hollow*3 whistle*2 vibeslead*2",
    air: "airstrings*3 hum airhalo*2", form: "club*3 journey*3", pump: [0.4, 0.6], space: { room: 1, hall: 4.2, tone: 5600, shimmer: 0 },
    feel: feel(0.66, 0.6, 0.55, 0.5, 0.48, 0.3, 0.3), mix: { keys: 1 }, voices: 4, words: "detroit soul machine electro strings futuristic retro vintage synthwave neon sci-fi 80s 90s motor_city kraftwerk juan_atkins derrick_may underworld",
  },

  // ================================================================ house
  deep: {
    genre: "house", name: "Deep", blurb: "Warm keys, soft kick, late night",
    bpm: [118, 123], swing: [0.12, 0.26], scales: "minor*4 dorian*5", chords: "onefournine*4 dorianlift*3 onesix*3 soulturn*2 velvet*3",
    kick: "four*8 double", kickSound: "k909tight*3 kdeep*3 k909*2", clap: "two4*6 late*2 push", clapSound: "cp909*2 cp808*3 rim808*2 sd808",
    hats: "sixteen*3 offghost*2 skip2*2 hop", hatKit: "909*3 808*3 78", open: "off*7", ride: 0.2, shaker: 0.55,
    perc: "tumbao*4 tumbao2*4 bongos*2 son bossa*2 rims", bass: "deep1*4 deep2*4 deep3*3 organ1", bassSound: "round*4 sub*3 organ*2 analog",
    keys: "deep*4 deep2*4 deep3*4 charleston*2", keySound: "rhodes*5 rhodesdark*4 organ90", lead: "motif*3 bells*2 none*3 chop*2", leadSound: "vibeslead*2 rhodeslead*2 softpluck*2 vox",
    air: "vinyl*4 rain airhalo*2 hum", form: "club*3 slow*4", pump: [0.4, 0.7], space: { room: 1, hall: 3.8, tone: 5200, shimmer: 0 },
    feel: feel(0.48, 0.52, 0.5, 0.65, 0.5, 0.18, 0.15), mix: { keys: 1 }, voices: 4, words: "deep warm late_night midnight smooth soulful jazzy bluesy jazz bossa_nova sexy elegant lounge cafe coffee_shop restaurant hotel chill mellow larry_heard mr_fingers kerri_chandler moodymann theo_parrish",
  },
  classic: {
    genre: "house", name: "Classic", blurb: "Chicago and New York: piano, organ, 909",
    bpm: [120, 126], swing: [0.1, 0.22], scales: "minor*5 dorian*3 major*2", chords: "onefour*3 andalus*3 onesix*3 velvet*3 disco*2 soul*2 round float",
    kick: "four*7 double*2", kickSound: "k909*5 k707*2 k909tight", clap: "two4*6 double*2 late", clapSound: "cp909*5 cp707*2 sd909*2",
    hats: "sixteen2*3 eights*2 hop*2 gallop", hatKit: "909*5 707*3", open: "off*8 late*2", ride: 0.4, shaker: 0.3,
    perc: "tumbao*2 tamb*3 bell707*2 son*2 toms*2", bass: "jack*4 chicago*4 chicago2*3 organ1*3 octaves", bassSound: "organ*4 round*2 analog*2 detroit*2",
    keys: "piano*5 piano2*4 garage offbeat*2 tresillo*2", keySound: "pianohouse*6 organ90*4", lead: "chop*4 motif*3 none*2", leadSound: "vox*4 whistle vibeslead*2 organlead*3",
    air: "airstrings*3 vinyl*2 none", form: "club*5 double*2", pump: [0.4, 0.6], space: { room: 1, hall: 3.2, tone: 6200, shimmer: 0 },
    feel: feel(0.7, 0.62, 0.55, 0.55, 0.4, 0.28, 0.12), mix: { keys: 1.5 }, voices: 4, words: "classic acid_house chicago new_york piano organ retro vintage 80s 90s oldschool jacking gospel diva happy hip_house ghetto juke footwork ballroom frankie_knuckles marshall_jefferson",
  },
  tech: {
    genre: "house", name: "Tech house", blurb: "Bouncy bass, dry drums, a hook",
    bpm: [124, 129], swing: [0.08, 0.2], scales: "minor*5 phrygian*2 dorian*2", chords: "still*5 onefour power*2",
    kick: "four*6 push*2 double*2", kickSound: "k909tight*4 k909*3 k909driven", clap: "two4*6 double*2 push*2", clapSound: "cp909*4 cp909dry*3 cp808",
    hats: "offghost*4 sixteen*2 gallop*2", hatKit: "909*6 707", open: "off*8", ride: 0.25, shaker: 0.55,
    perc: "tumbao*3 bongos*2 toms*2 blocks*2 rims*2 euclid*2", bass: "techhouse*4 techhouse2*4 bounce*4", bassSound: "fmdonk*4 fmbass*3 round*2 picked*2",
    keys: "none*3 stab2*3 dub2*2 techno", keySound: "stab*3 hollowstab*3 organ90", lead: "chop*5 seq*3 motif*2", leadSound: "vox*5 bleep*2 fmwood*2",
    air: "hum*2 space none*2", form: "club*4 double*4", pump: [0.55, 0.65], space: { room: 0.7, hall: 2.8, tone: 6000, shimmer: 0 },
    feel: feel(0.76, 0.46, 0.55, 0.6, 0.28, 0.42, 0.3), mix: { bass: 1 }, voices: 3, words: "tech_house bouncy groovy ibiza funky dirtybird bassline party bass-house slap-house future-house fashion runway fisher john_summit chris_lake",
  },
  garage: {
    genre: "garage", name: "2-step", blurb: "Skipping drums with chopped vocals",
    bpm: [130, 135], swing: [0.22, 0.36], scales: "minor*5 dorian*3", chords: "onesix*3 velvet*3 onefournine*3 soulturn*2 yearn*2",
    kick: "step*4 step2*5", kickSound: "k909tight*4 k909*2 klinn*2", clap: "garage*4 two4*3 ghosts*3", clapSound: "sd909snap*3 cp909*2 sdlinn*2 rim909",
    hats: "skip*6 skip2*2 shuffle*2", hatKit: "909*4 linn*3", open: "skip*3 one*2 last*2", ride: 0.05, shaker: 0.4,
    perc: "rims*3 blocks*3 bongos*2 tamb8", bass: "garage1*4 garage2*4 garage3*3", bassSound: "organ*4 sub*3 reese*3 fmbass",
    keys: "garage*4 garage2*4 push*2 deep2", keySound: "organ90*4 rhodes*3 stab*3", lead: "chop*7 motif*2", leadSound: "vox*7 oohs*2 vibeslead",
    air: "vinyl*2 rain airhalo none", form: "club*3 double*3", pump: [0.3, 0.5], space: { room: 0.9, hall: 3.2, tone: 6000, shimmer: 0 },
    feel: feel(0.66, 0.5, 0.52, 0.85, 0.4, 0.3, 0.25), voices: 4, words: "2-step two-step skippy skipping shuffle london classic oldschool wookie sweet_female_attitude",
  },
  french: {
    genre: "house", name: "French touch", blurb: "Looped disco through a moving filter",
    bpm: [120, 127], swing: [0.06, 0.18], scales: "minor*6 dorian*2 major*2", chords: "french*5 disco*5 andalus*2 soulturn*2 round*2",
    kick: "four*8 double", kickSound: "k909*5 k909long*2 klinn", clap: "two4*7 push*2", clapSound: "cp909*4 cplinn*3 sdlinn",
    hats: "sixteen2*3 eights*3 roll", hatKit: "909*5 linn*3", open: "off*9", ride: 0.2, shaker: 0.3,
    perc: "tumbao*2 tamb*3 bell*2 bongos", bass: "french*5 octaves2*4 octaves*2 walk*3", bassSound: "analog*4 detroit*3 round*2",
    keys: "disco2*4 disco*3 piano2*3 sync*2", keySound: "filterdisco*8 strings", lead: "chop*3 arp*2 motif*3 none", leadSound: "vox*3 whistle*2 hollow*2 trance",
    air: "airstrings*3 vinyl none", form: "double*4 club*3", pump: [0.72, 0.9], space: { room: 0.9, hall: 3, tone: 6500, shimmer: 0 },
    feel: feel(0.74, 0.66, 0.58, 0.45, 0.34, 0.45, 0.15), mix: { keys: 1.5 }, voices: 4, words: "french_touch disco filter filtered daft_punk justice funk funky nu_disco nudisco italo 70s electro_house",
  },
  lofi: {
    genre: "house", name: "Lo-fi house", blurb: "Dusty drums and worn-out keys",
    bpm: [114, 122], swing: [0.14, 0.28], scales: "minor*4 dorian*4 major", chords: "onesix*3 velvet*3 onefournine*3 mist round soulturn*2",
    kick: "four*7 double*2", kickSound: "kdust*5 k707*2 k78", clap: "two4*6 late*2", clapSound: "sddust*4 cp707*3 sd78*2",
    hats: "offghost*3 sixteen*2 hop*2 shuffle", hatKit: "dust*5 78*3 707", open: "off*6 one", ride: 0.25, shaker: 0.4,
    perc: "tamb8*2 tumbao2*2 rims*2 bongos none*2", bass: "deep1*3 deep2*3 lofi*4 jack*2", bassSound: "round*4 sub*3 organ",
    keys: "deep*4 charleston*3 deep3*3 hold*2", keySound: "lofikeys*6 felt*2 rhodesdark*2", lead: "motif*4 bells*2 chop*2 none*2", leadSound: "feltlead*2 rhodeslead*3 vox musicbox kalimba",
    air: "vinyl*6 rain*2 radio", form: "slow*4 club*2", pump: [0.55, 0.8], space: { room: 0.9, hall: 3.6, tone: 4200, shimmer: 0 },
    feel: feel(0.46, 0.5, 0.46, 0.62, 0.46, 0.5, 0.2), mix: { keys: 1, lead: 1 }, voices: 4, words: "lofi dusty nostalgic tape worn vhs sad lonely rainy cozy bedroom outsider_house mall_grab ross_from_friends",
  },
  progressive: {
    genre: "house", name: "Progressive", blurb: "Slow builds, wide pads, rolling bass",
    bpm: [120, 125], swing: [0.02, 0.1], scales: "minor*6 dorian*3", chords: "epic*3 fall*3 onesix*3 yearn*2 dorianlift*2",
    kick: "four*8 push", kickSound: "k909*3 k909long*3 k909tight", clap: "two4*6 four", clapSound: "cp909*3 cp808*3 cplinn",
    hats: "offghost*3 sixteen*3", hatKit: "909*5 808", open: "off*8", ride: 0.35, shaker: 0.6,
    perc: "euclid*2 tumbao2*2 rims*2 blocks*2 bongos", bass: "prog*5 offpush*3 rolling*2 deep3", bassSound: "analog*4 reese*3 round*2",
    keys: "hold*5 long*2 push*2", keySound: "haze*3 warm*3 strings*2 airpad*2", lead: "arp*6 motif*4 bells", leadSound: "softpluck*4 sawpluck*2 trance*2 kalimba",
    air: "airhalo*3 airstrings*2 sea", form: "journey*6", pump: [0.6, 0.9], space: { room: 1.2, hall: 5.5, tone: 5400, shimmer: 0.12 },
    feel: feel(0.6, 0.58, 0.54, 0.4, 0.62, 0.22, 0.15), mix: { keys: 1, lead: 0.5 }, voices: 4, words: "progressive sunset beach open-air wide journey balearic tropical island road_trip melodic emotional cinematic epic anthemic uplifting euphoric dreamy dream_house eric_prydz deadmau5",
  },
  afro: {
    genre: "house", name: "Afro", blurb: "Woven percussion under a simple melody",
    bpm: [118, 123], swing: [0.06, 0.18], scales: "minor*5 dorian*4 phrygian", chords: "onefour*3 onesix*2 still*3 onefive*2 dorianlift",
    kick: "four*6 tribal*3", kickSound: "k909tight*3 kdeep*3 k909", clap: "rimclave*4 rimthree*3 two4*2", clapSound: "rim808*3 rim909*3 rimlinn*2",
    hats: "gallop*3 offghost*2 sixteen", hatKit: "808*3 909*2 78", open: "off*4 two", ride: 0.1, shaker: 0.9,
    perc: "afro*6 tumbao*4 talk*5 agogo*4 bongos*3 cascara*2", bass: "afro1*5 deep3*3 steps", bassSound: "sub*4 round*4 analog",
    keys: "hold*3 dub2*2 charleston*2 none", keySound: "warm*3 rhodes*2 choir*2 airpad", lead: "motif*5 arp*3 call*3", leadSound: "kalimba*5 marimba*4 nylon*2 oohs*2 koto",
    air: "airchoir*3 wind birds*2 airhalo", form: "journey*4 club*2", pump: [0.4, 0.7], space: { room: 1.1, hall: 4.6, tone: 5400, shimmer: 0 },
    feel: feel(0.6, 0.52, 0.72, 0.68, 0.5, 0.18, 0.22), mix: { perc: 2 }, voices: 3, words: "afro african latin tribal organic gqom percussion drums desert kalimba marimba shamanic primal black_coffee",
  },

  // ================================================================ ambient
  drift: {
    genre: "ambient", name: "Drift", blurb: "Loops of different lengths that never line up",
    bpm: [66, 84], swing: [0, 0], scales: "major*4 lydian*5 mixolydian dorian*2", chords: "wide*3 plagal*4 float*2 open*3 lydian*2",
    kick: "none", kickSound: "kheart", clap: "none", clapSound: "rimdub",
    hats: "none", hatKit: "noise", open: "none", ride: 0, shaker: 0,
    perc: "none*3 drips", bass: "none*2 root*3 drone", bassSound: "bowed*3 slowbass*3 dubsub",
    keys: "hold*8", keySound: "airpad*3 warm*3 halo*3 bowedpad glass", lead: "loops*9 bells", leadSound: "feltlead*4 glasslead*2 vibeslead*2 musicbox*2 celesta*2 kalimba",
    air: "sea*2 rain*2 airhalo*3 airglass*3 hum vinyl", form: "bloom*5", pump: [0, 1], space: { room: 2.4, hall: 9, tone: 4600, shimmer: 0.3 },
    feel: feel(0.18, 0.72, 0.35, 0.3, 0.85, 0.08, 0.3), mix: { bass: -5, lead: 1.5, air: 2 }, voices: 4, words: "drift eno brian_eno airports floating weightless calm sleep sleeping asleep soft peaceful generative gentle meditation meditative yoga spa relax healing zen new_age chillout chill warm cozy forest mountain field_recordings",
  },
  drone: {
    genre: "ambient", name: "Drone", blurb: "One slow mass of sound, always moving",
    bpm: [60, 72], swing: [0, 0], scales: "minor*4 dorian*3 lydian*2 phrygian", chords: "wide*5 power*3 stillsus*2 mist",
    kick: "none*5 heart", kickSound: "kheart", clap: "none", clapSound: "rimdub",
    hats: "none", hatKit: "noise", open: "none", ride: 0, shaker: 0,
    perc: "none*3 metalfar", bass: "drone*7 root", bassSound: "drone*5 bowed*4",
    keys: "hold*8", keySound: "bowedpad*5 haze*3 choir*3 stringslow*2", lead: "none*4 loops*2 bells", leadSound: "glasslead*3 tubular*2 oohs*2",
    air: "airbowed*4 wind*3 space*3 airchoir*3", form: "bloom*5", pump: [0, 1], space: { room: 3, hall: 12, tone: 3400, shimmer: 0.2 },
    feel: feel(0.15, 0.32, 0.2, 0.1, 0.95, 0.3, 0.4), mix: { bass: -3, lead: 1.5, air: 2 }, voices: 4, words: "drone doom cathedral church sacred monolith heavy deep shoegaze stars_of_the_lid tim_hecker",
  },
  space: {
    genre: "ambient", name: "Space", blurb: "Berlin school: sequencers under wide strings",
    bpm: [92, 112], swing: [0, 0.03], scales: "minor*5 dorian*4 phrygian", chords: "mist*3 tide*3 onefour*2 still*3 cold*2",
    kick: "none*4 heart2 slow", kickSound: "kheart*3 k808", clap: "none", clapSound: "rimdub",
    hats: "none*3 sparse", hatKit: "noise*2 78", open: "none", ride: 0, shaker: 0.1,
    perc: "none*3 zaps blips", bass: "pulse*4 octaves*2 rolling*2 root", bassSound: "picked*4 analog*4 round",
    keys: "hold*8", keySound: "stringslow*5 choir*3 haze*4", lead: "arp*6 seq*5 motif*2", leadSound: "sawpluck*4 softpluck*3 whistle*2 hollow*2",
    air: "airstrings*3 airchoir*3 space*2 radio", form: "bloom*3 rise*4", pump: [0, 1], space: { room: 2, hall: 8, tone: 4600, shimmer: 0.12 },
    feel: feel(0.42, 0.42, 0.5, 0.2, 0.75, 0.25, 0.25), mix: { bass: -4, lead: 1, air: 2 }, voices: 4, words: "space spacey space_music cosmic galactic futuristic retro synthwave neon krautrock berlin_school tangerine_dream klaus_schulze vangelis blade_runner interstellar sequencer kosmische sci-fi stars planetarium synth",
  },
  pulse: {
    genre: "ambient", name: "Ambient techno", blurb: "Broken beats under soft clouds",
    bpm: [88, 116], swing: [0.04, 0.18], scales: "minor*4 dorian*4 lydian*2 major", chords: "mist*3 float*3 onefournine*3 plagal*2 dorianlift*2",
    kick: "broken*4 breaks*2 electro*3 dub*2 half*2", kickSound: "k808tight*3 kdeep*3 k606*2", clap: "rimdub*2 rimsparse*2 half*2 ghosts*2 two4*2", clapSound: "sd808*3 rim808*2 sd606 rimdub*2",
    hats: "broken*3 minimal*3 skip2*3 sixteen", hatKit: "808*3 606*3 78*2 noise", open: "one*3 two*2 none*2", ride: 0.05, shaker: 0.25,
    perc: "glitch*5 drips*3 blocks*2 euclid*2 metalfar", bass: "dub1*3 dub2*3 dubtechno*3 steps*2", bassSound: "dubsub*4 sub*3 round*2",
    keys: "hold*7 dub3", keySound: "warm*4 haze*3 airpad*4 halo*2", lead: "bells*3 arp*3 loops*3 motif*2", leadSound: "fmbell*4 vibeslead*2 musicbox*2 softpluck*3 kalimba",
    air: "vinyl*2 rain*2 airhalo*3 birds sea", form: "rise*5 bloom", pump: [0.3, 0.9], space: { room: 1.8, hall: 7, tone: 4600, shimmer: 0.2 },
    feel: feel(0.42, 0.55, 0.45, 0.5, 0.75, 0.22, 0.4), mix: { bass: -3, keys: 2, lead: 1, air: 2 }, voices: 4, words: "ambient_techno ambient_house idm aphex_twin boards_of_canada autechre selected_ambient_works braindance electronica downtempo trip_hop hypnotic glitchy four_tet tycho bonobo moby orbital orb klf",
  },
  dubamb: {
    genre: "ambient", name: "Dub ambient", blurb: "Bass weight, sirens and endless echo",
    bpm: [70, 92], swing: [0.06, 0.2], scales: "minor*5 dorian*4", chords: "still*3 onefour*3 stillnine*3 mist",
    kick: "slow*3 half*3 dub*3", kickSound: "kdeep*3 k808*3 kheart", clap: "rimdub*4 half*2 rimsparse*2", clapSound: "rimdub*5 cpdub*3",
    hats: "minimal*3 off*3 sparse*2", hatKit: "808*2 606*2 noise*2", open: "none*2 one*2 off", ride: 0, shaker: 0.3,
    perc: "drips*4 blocks*2 tumbao2 metalfar*2", bass: "dub1*4 dub2*4 steps*3", bassSound: "dubsub*6 sub*2",
    keys: "skank*4 dub*3 dub2*2 hold*2", keySound: "dubchord*5 organ90*2 rhodesdark*2", lead: "call*4 bells*2 none*2", leadSound: "siren*4 whistle*2 glasslead vibeslead",
    air: "vinyl*3 rain*3 sea wind", form: "rise*3 bloom*3", pump: [0.25, 0.9], space: { room: 2, hall: 8, tone: 3600, shimmer: 0 },
    feel: feel(0.34, 0.4, 0.38, 0.5, 0.92, 0.24, 0.4), mix: { perc: 1, bass: -3, keys: 3, lead: 1, air: 2 }, voices: 3, words: "dub dubby reggae echo smoky underwater stoned siren king_tubby lee_perry psybient",
  },
  glass: {
    genre: "ambient", name: "Glass", blurb: "Bells, music boxes and frozen air",
    bpm: [72, 96], swing: [0, 0.06], scales: "lydian*5 major*4 dorian", chords: "lydian*3 glow*2 plagal*3 float*3 hymn*2",
    kick: "none*4 heart", kickSound: "kheart", clap: "none", clapSound: "rimdub",
    hats: "none*4 sparse", hatKit: "noise*2 78", open: "none", ride: 0, shaker: 0,
    perc: "none*2 drips*2 glitch", bass: "none root*4 rootfifth", bassSound: "bowed*3 slowbass*2 dubsub*2",
    keys: "hold*8", keySound: "halo*5 glass*4 airpad*2 choir", lead: "loops*4 arp*4 bells*3", leadSound: "musicbox*4 celesta*4 glock*2 glasslead*3 fmbell kalimba*2",
    air: "airglass*4 airhalo*3 wind rain birds", form: "bloom*5 rise", pump: [0, 1], space: { room: 2.6, hall: 9, tone: 6200, shimmer: 0.45 },
    feel: feel(0.22, 0.85, 0.42, 0.2, 0.88, 0.05, 0.3), mix: { bass: -7, keys: 1, lead: 2, air: 2 }, voices: 4, words: "glass glassy bells crystal ice icy frozen music_box twinkle fairy snow winter christmas sparkle vaporwave",
  },
  dawn: {
    genre: "ambient", name: "Dawn", blurb: "Felt piano, strings and first light",
    bpm: [62, 84], swing: [0, 0.05], scales: "major*6 lydian*2 mixolydian", chords: "dawn*4 hymn*3 sunset*3 plagal*2 glow",
    kick: "none*4 heart", kickSound: "kheart", clap: "none", clapSound: "rimdub",
    hats: "none", hatKit: "noise", open: "none", ride: 0, shaker: 0,
    perc: "none*4 drips", bass: "root*5 rootfifth*2", bassSound: "bowed*3 slowbass*3 dubsub*2",
    keys: "hold*7", keySound: "stringslow*4 warm*3 felt*3 airpad*2", lead: "motif*5 loops*4 arp*2", leadSound: "feltlead*7 nylon*2 oohs*2 celesta",
    air: "birds*4 sea*3 airstrings*3 rain", form: "rise*4 bloom*3", pump: [0, 1], space: { room: 2.2, hall: 7.5, tone: 4800, shimmer: 0.2 },
    feel: feel(0.25, 0.85, 0.4, 0.25, 0.78, 0.05, 0.12), mix: { bass: -6, lead: 2, air: 2 }, voices: 4, words: "dawn morning hope hopeful piano neoclassical neo_classical modern_classical classical orchestral orchestra soundtrack film cinematic emotional nostalgic bittersweet tender beautiful sunrise spring autumn nature nils_frahm olafur_arnalds einaudi hans_zimmer",
  },
  dark: {
    genre: "ambient", name: "Dark", blurb: "Low light, metal and distant weather",
    bpm: [58, 80], swing: [0, 0.05], scales: "phrygian*5 locrian*2 minor*4 harmonic", chords: "shadow*5 wide*3 cold*3 power",
    kick: "none*3 heart*3 half", kickSound: "kheart*3 k808long*2", clap: "none*4 rimsparse", clapSound: "rimdub*2 cpdub",
    hats: "none*4 sparse", hatKit: "noise*2 606", open: "none", ride: 0, shaker: 0,
    perc: "metalfar*5 metalhit*2 none glitch*2 drips", bass: "drone*5 root*3 heartbeat", bassSound: "drone*5 slowbass*2 boom*2",
    keys: "hold*7", keySound: "bowedpad*5 choir*3 haze*2 stringslow*2", lead: "bells*3 none*3 call*2 loops", leadSound: "tubular*4 whistle*2 feltlead*2 glasslead",
    air: "wind*4 space*4 airbowed*3 radio*2 airchoir", form: "bloom*4 rise*2", pump: [0, 1], space: { room: 2.8, hall: 11, tone: 2800, shimmer: 0 },
    feel: feel(0.24, 0.08, 0.28, 0.2, 0.9, 0.45, 0.5), mix: { bass: -3, lead: 1, air: 2 }, voices: 3, words: "dark scary horror ominous creepy eerie spooky haunted night cave industrial tense gloomy sinister gothic medieval dungeon-synth witch witchy witchcraft occult ritual",
  },
  // ================================================================ UK garage, next to the 2-step above
  speedgarage: {
    genre: "garage", name: "Speed garage", blurb: "Four to the floor under a warped bass",
    bpm: [130, 136], swing: [0.16, 0.3], scales: "minor", chords: "still*3 onesix*3 onefour*2 steps*2",
    kick: "four*6 double*2 push", kickSound: "k909*3 k909tight*4 k909driven*2", clap: "two4*4 double*2 garage*2", clapSound: "cp909*4 sd909snap*3 cp909dry",
    hats: "skip3*4 skip*3 gallop*2", hatKit: "909*6 linn", open: "off*7 late*2", ride: 0.15, shaker: 0.4,
    perc: "rims*3 bongos*3 blocks*2 tumbao2 euclid", bass: "warp*6 garage4*3 garage2*2", bassSound: "warp*7 reese*3 organ",
    keys: "organ*4 garage*3 stab2*2 none", keySound: "organstab*5 stab*3 organ90*2", lead: "chop*7 motif none*2", leadSound: "voxhigh*4 vox*5 hoover",
    air: "none*2 space hum radio", form: "dubplate*4 double*3", pump: [0.45, 0.6], space: { room: 0.8, hall: 2.8, tone: 6000, shimmer: 0 },
    feel: feel(0.8, 0.42, 0.56, 0.7, 0.32, 0.5, 0.3), mix: { bass: 1, keys: 1 }, voices: 3, words: "speed_garage warp warped bouncy party armand_van_helden 187_lockdown double_99 ripgroove",
  },
  sheffield: {
    genre: "garage", name: "Bassline garage", blurb: "Sheffield bounce: the bass is the hook",
    bpm: [136, 142], swing: [0.1, 0.22], scales: "minor", chords: "onesix*3 steps*3 andalus*2 still*2",
    kick: "four*7 double*3", kickSound: "k909tight*4 k909driven*3 k909", clap: "two4*6 double*3", clapSound: "cp909*3 sd909snap*4 cp909big",
    hats: "gallop*3 skip3*3 offghost*3", hatKit: "909*7", open: "off*8 late*2", ride: 0.2, shaker: 0.3,
    perc: "rims*2 blocks*2 toms*2 euclid*2 none", bass: "bassline*7 bounce*3 garage4*2", bassSound: "fmdonk*5 organ*3 warp*3 fmbass*2",
    keys: "organ*3 stab2*3 garage2*2 piano", keySound: "organstab*4 rave*2 pianohouse*2 stab*2", lead: "chop*6 seq*2 motif*2", leadSound: "voxhigh*6 vox*2 bleep*2",
    air: "none*3 airstrings space", form: "dubplate*3 double*4", pump: [0.4, 0.5], space: { room: 0.7, hall: 2.4, tone: 6400, shimmer: 0 },
    feel: feel(0.88, 0.5, 0.6, 0.55, 0.26, 0.55, 0.35), mix: { bass: 1.5 }, voices: 3, words: "bassline_garage sheffield niche bouncy hard party banger t2 dj_q",
  },
  sunday: {
    genre: "garage", name: "Soulful garage", blurb: "Sunny organ, warm chords and a sung hook",
    bpm: [128, 133], swing: [0.2, 0.34], scales: "minor*7 major*3", chords: "soulturn*4 velvet*4 stroll*3 rainy*2 porch*2 study*2",
    kick: "four*4 step2*3 step*2", kickSound: "k909tight*4 kdeep*2 klinn*2", clap: "two4*4 garage*4 late", clapSound: "cp909*3 sd909snap*2 sdlinn*2 rim909*2",
    hats: "skip*5 skip4*3 shuffle*2", hatKit: "909*4 linn*3", open: "off*4 skip*3", ride: 0.15, shaker: 0.6,
    perc: "bongos*4 tumbao2*3 tamb8*2 rims*2 blocks", bass: "garage1*3 garage3*3 deep3*2 walk*2", bassSound: "organ*5 round*4 sub",
    keys: "garage*4 garage2*3 charleston*2 deep*2", keySound: "rhodes*5 organ90*4 pianohouse*2", lead: "chop*5 motif*4", leadSound: "vox*4 oohs*4 organlead*2 vibeslead*2",
    air: "airstrings*2 airhalo vinyl none*2", form: "club*4 double*2", pump: [0.3, 0.5], space: { room: 1, hall: 3.4, tone: 6200, shimmer: 0 },
    feel: feel(0.62, 0.7, 0.55, 0.8, 0.42, 0.18, 0.12), mix: { keys: 1 }, voices: 4, words: "soulful soul warm happy sunny summer uplifting jazzy smooth gospel sunday mj_cole tuff_jam todd_edwards artful_dodger craig_david",
  },
  futuregarage: {
    genre: "garage", name: "Future garage", blurb: "Night rain, far voices and broken 2-step",
    bpm: [128, 136], swing: [0.18, 0.34], scales: "minor", chords: "mist*2 yearn*3 rainy*3 onesix*3 lift*2 skyline*2",
    kick: "step4*4 step*3 step3*2 broken", kickSound: "kdeep*4 k808tight*3 ktape*2", clap: "garage2*3 garage*3 two4*2 ghosts*2", clapSound: "rimdust*3 rim909*3 sddust*2 sd808*2",
    hats: "skip4*3 skip*3 broken*2 minimal", hatKit: "dust*4 78*2 606*2", open: "one*3 none*3 last", ride: 0, shaker: 0.3,
    perc: "drips*3 metalfar*2 glitch*3 blocks*2", bass: "dub1*3 steps*3 garage2*2 wobble", bassSound: "sub*5 reese*4 dubsub*3",
    keys: "hold*6 long*2 dub3", keySound: "airpad*3 warm*3 haze*3 halo*2 rhodesdark*2", lead: "chop*7 call*3 bells", leadSound: "oohs*5 vox*4 voxhigh*3 fmbell",
    air: "rain*5 vinyl*5 airhalo*2 airchoir*2", form: "journey*4 slow*3", pump: [0.35, 0.8], space: { room: 1.7, hall: 6.5, tone: 4200, shimmer: 0.1 },
    feel: feel(0.46, 0.34, 0.44, 0.78, 0.82, 0.38, 0.4), mix: { keys: 3, lead: 1.5, air: 2.5 }, voices: 4, words: "future_garage burial night bus night_bus rainy sad melancholic emotional atmospheric dreamy deep mount_kimbie jamie_xx post-dubstep post_dubstep",
  },
  darkgarage: {
    genre: "garage", name: "Dark garage", blurb: "Bare drums, a growling sub and dread",
    bpm: [134, 140], swing: [0.16, 0.3], scales: "phrygian*5 minor*4 harmonic*2", chords: "still*4 power*3 neaplong*3",
    kick: "step*3 step3*3 step4*3 half", kickSound: "k909tight*4 k808tight*2 k909driven*2", clap: "garage2*3 two4*3 wobble*3", clapSound: "sd909snap*4 sd808snap*2 rim909*2",
    hats: "skip3*3 skip4*3 minimal*2 broken", hatKit: "909*4 606*3", open: "one*3 last*2 none*2", ride: 0, shaker: 0.2,
    perc: "metalhit*3 rims*3 toms2*2 blocks*2 metalfar", bass: "wobble*5 steps*2 garage3*3 garage4*2", bassSound: "wobble*6 reese*4 sub*3",
    keys: "none*3 dub2*3 dub3*2 single", keySound: "stab*3 dubchord*3 stringslow hollowstab*2", lead: "call*3 seq*3 none*2 chop", leadSound: "siren*2 hollow*3 bleep*2 koto*2 vox",
    air: "space*4 wind*2 radio airbowed", form: "dubplate*4 tunnel*3", pump: [0.3, 0.6], space: { room: 1.1, hall: 4.4, tone: 4200, shimmer: 0 },
    feel: feel(0.64, 0.16, 0.42, 0.66, 0.52, 0.6, 0.45), mix: { bass: 0.5, hats: 1.5, keys: 1 }, voices: 3, words: "dark_garage dark dubstep grime wobble wobbly sinister dread hard heavy croydon benga skream digital_mystikz el-b horsepower",
  },
  breakstep: {
    genre: "garage", name: "Breakstep", blurb: "Rolling breakbeats with a garage bounce",
    bpm: [130, 137], swing: [0.12, 0.26], scales: "minor", chords: "onefour*3 onesix*3 still*2 epicshort*2 skyline",
    kick: "breaks*6 step3*2 broken", kickSound: "k909*3 klinn*3 k909driven*2", clap: "breaks*6 ghosts*2 garage2", clapSound: "sd909*4 sdlinn*3 sd909snap*2",
    hats: "eights*3 hop*3 skip2*3", hatKit: "909*4 linn*4", open: "last*3 two*2 one*2", ride: 0.35, shaker: 0.3,
    perc: "bongos*3 tamb8*2 euclid*2 rims*2", bass: "garage2*3 warp*3 garage3*3 octaves", bassSound: "reese*5 warp*2 sub*3 analog",
    keys: "push*3 garage*2 sync*2 long*2", keySound: "stab*3 rave*3 strings*2 pianohouse*2", lead: "chop*5 arp*2 motif*2", leadSound: "voxhigh*3 vox*3 trance*2 hollow",
    air: "airstrings*2 space vinyl none", form: "club*3 dubplate*4", pump: [0.3, 0.5], space: { room: 1, hall: 3.4, tone: 6000, shimmer: 0 },
    feel: feel(0.8, 0.48, 0.64, 0.6, 0.4, 0.52, 0.35), voices: 4, words: "breakstep rave energetic overmono dj_hype stanton_warriors",
  },
  newwave: {
    genre: "garage", name: "New wave", blurb: "Glossy chords, big feelings, a chopped voice",
    bpm: [130, 136], swing: [0.12, 0.24], scales: "minor*5 major*4", chords: "skyline*4 epicshort*3 lift*3 yearn*2 porch*2 tender*3 sunset",
    kick: "step2*4 step3*3 four*3", kickSound: "k909*3 k909tight*4", clap: "garage*4 two4*4", clapSound: "cp909*3 sd909snap*3 cplinn*2",
    hats: "skip*4 skip3*3 offghost*2", hatKit: "909*6 808", open: "skip*3 off*3 last", ride: 0.15, shaker: 0.5,
    perc: "blocks*2 rims*2 euclid*2 glitch*2", bass: "garage2*3 garage1*3 prog*2 steps*2", bassSound: "reese*4 sub*4 analog*2",
    keys: "push*3 garage2*3 hold*3 long*2", keySound: "warm*2 strings*2 stab*3 rhodes*2 pianohouse*2", lead: "chop*7 arp*3", leadSound: "voxhigh*5 vox*4 sawpluck*2 softpluck*2",
    air: "airhalo*3 vinyl*2 airstrings*2", form: "journey*2 double*4 dubplate*2", pump: [0.5, 0.8], space: { room: 1.2, hall: 4.6, tone: 6000, shimmer: 0.12 },
    feel: feel(0.7, 0.62, 0.54, 0.6, 0.56, 0.28, 0.28), mix: { keys: 1, lead: 1 }, voices: 4, words: "modern new_wave_garage emotional euphoric uplifting anthemic happy fred_again disclosure sammy_virji interplanetary_criminal joy_orbison pinkpantheress",
  },

  // ================================================================ lofi
  study: {
    genre: "lofi", name: "Study beats", blurb: "Soft keys and an easy beat to think to",
    bpm: [74, 84], swing: [0.22, 0.38], scales: "major*5 dorian*3 minor*2", chords: "study*4 porch*4 jazz*3 round*2 stroll*2 onefournine*2",
    kick: "boombap*4 lazy*4 boombap2", kickSound: "kdust*4 ktape*4 kboom*2", clap: "lofi*4 two4*4", clapSound: "sddust*4 sdtape*3 rimdust*3",
    hats: "lofi*5 lofi2*3", hatKit: "dust*6 78*2", open: "none*5 last", ride: 0, shaker: 0.25,
    perc: "none*4 tamb8 rims blocks", bass: "boombap*4 upright*3 lofi*2", bassSound: "round*4 upright*4 sub*2",
    keys: "lazy*4 lazy2*3 hold*2 charleston", keySound: "lofikeys*6 tapepiano*3 rhodesdark*2", lead: "motif*5 bells*3 none*2", leadSound: "tapevibes*3 feltlead*2 tapenylon*3 rhodeslead",
    air: "vinyl*7 rain*2 hum*2", form: "tape*4 loop*4", pump: [0.28, 0.6], space: { room: 0.8, hall: 2.6, tone: 3800, shimmer: 0 },
    feel: feel(0.34, 0.62, 0.42, 0.66, 0.4, 0.44, 0.14), mix: { keys: 5, bass: -3, air: 1.5 }, voices: 4, words: "study studying focus coding reading working homework chill chilled relaxing lofi_girl nujabes",
  },
  boombap: {
    genre: "lofi", name: "Boom bap", blurb: "Knocking drums and a dusty loop",
    bpm: [84, 94], swing: [0.18, 0.34], scales: "minor", chords: "onesix*3 stroll*3 onefournine*3 stillnine*2 steps*2",
    kick: "boombap*5 boombap2*5", kickSound: "kboom*6 kdust*3", clap: "two4*4 lofi*4 ghosts*2", clapSound: "sdtape*5 sddust*3 sd909",
    hats: "lofi*4 lofi2*4 eights*2", hatKit: "dust*5 linn*2", open: "last*3 one*2 none*3", ride: 0.05, shaker: 0.15,
    perc: "tamb8*3 bongos*2 bell707 blocks", bass: "boombap*5 upright*3 stroll", bassSound: "upright*5 round*3 boom*2",
    keys: "chops*5 lazy2*3 stab2*2", keySound: "tapepiano*5 lofikeys*3 vibes*2", lead: "chop*3 motif*3 none*2 call", leadSound: "tapevibes*3 vox*2 oohs koto*2 rhodeslead",
    air: "vinyl*8 radio*2 hum", form: "tape*5 loop*2", pump: [0.25, 0.5], space: { room: 0.6, hall: 2, tone: 4200, shimmer: 0 },
    feel: feel(0.55, 0.38, 0.5, 0.68, 0.24, 0.62, 0.2), mix: { keys: 5, bass: -2, hats: 1, air: 1.5 }, voices: 4, words: "boom_bap boombap hip_hop hip-hop rap head_nod hard raw dirty golden_age 90s j_dilla dilla madlib mf_doom pete_rock dj_premier",
  },
  jazzhop: {
    genre: "lofi", name: "Jazz hop", blurb: "Brushes, upright bass and ninth chords",
    bpm: [80, 92], swing: [0.24, 0.4], scales: "major*4 dorian*5 minor*2", chords: "jazz*5 stroll*4 porch*3 round*3 dorianlift*2 study*2",
    kick: "lazy*4 boombap*4", kickSound: "ktape*5 kdust*4", clap: "ghosts*4 lofi*3 two4*2", clapSound: "brush*5 rimdust*3 sddust*2",
    hats: "brush*5 lofi2*3", hatKit: "78*4 dust*4", open: "none*4 last", ride: 0.4, shaker: 0.2,
    perc: "none*5 bongos blocks", bass: "upright*5 stroll*5 walk*2", bassSound: "upright*9 round",
    keys: "charleston*4 lazy2*3 chops*3 deep", keySound: "lofikeys*5 rhodesdark*3 tapepiano*3", lead: "motif*7 call*2", leadSound: "tapevibes*5 tapenylon*3 rhodeslead*2 feltlead",
    air: "vinyl*6 hum*2 none", form: "loop*4 tape*3", pump: [0.18, 0.5], space: { room: 0.9, hall: 2.8, tone: 4600, shimmer: 0 },
    feel: feel(0.42, 0.6, 0.52, 0.76, 0.38, 0.3, 0.22), mix: { keys: 4, bass: -2, lead: 2, hats: 2 }, voices: 4, words: "jazz_hop jazzhop chillhop jazzy jazz bluesy smooth swinging cafe coffee_shop late_night midnight elegant bill_evans",
  },
  rainy: {
    genre: "lofi", name: "Rainy day", blurb: "Felt piano at a wet window",
    bpm: [68, 78], swing: [0.16, 0.32], scales: "minor", chords: "rainy*4 sigh*4 fall*2 onesix*3 yearn*2",
    kick: "lazy*6 slow*2", kickSound: "ktape*6 kdust*2", clap: "two4*3 half*2 rimsparse*2 lofi*2", clapSound: "rimdust*4 brush*2 sddust*3",
    hats: "lofi*3 minimal*2 brush*2", hatKit: "dust*5 78*2", open: "none", ride: 0, shaker: 0.1,
    perc: "none*4 drips*2", bass: "lofi*3 stroll*2 steps*3 root", bassSound: "round*4 sub*3 upright*3",
    keys: "lazy*4 hold*4", keySound: "tapepiano*6 felt*4 lofikeys", lead: "motif*5 bells*4 none", leadSound: "feltlead*5 musicbox*2 tapevibes*2 tapenylon*2",
    air: "rain*9 vinyl*4", form: "loop*4 tape*3", pump: [0.2, 0.7], space: { room: 1.2, hall: 4.2, tone: 3600, shimmer: 0 },
    feel: feel(0.26, 0.32, 0.38, 0.55, 0.6, 0.36, 0.14), mix: { keys: 6, bass: -4, lead: 2, hats: 2, air: 3 }, voices: 4, words: "rainy sad lonely melancholic melancholy heartbroken nostalgic autumn moody idealism",
  },
  sleepy: {
    genre: "lofi", name: "Sleepy", blurb: "Hardly a beat, only a warm glow",
    bpm: [62, 72], swing: [0.14, 0.28], scales: "major*6 lydian*2 dorian", chords: "tender*4 porch*3 study*3 plagal*2 float*2",
    kick: "slow*5 heart*3 none", kickSound: "ktape*5 kheart*4", clap: "rimsparse*4 half*2 none*3", clapSound: "rimdust*5 brush*3",
    hats: "sparse*3 brush*2 none*3", hatKit: "78*3 dust*3", open: "none", ride: 0, shaker: 0.05,
    perc: "none*5 drips", bass: "root*4 steps*3 stroll*2", bassSound: "sub*4 round*3 upright*2",
    keys: "hold*5 lazy*4", keySound: "lofikeys*4 felt*3 warm*3 tapeguitar*2", lead: "bells*5 motif*3 loops*2", leadSound: "musicbox*3 kalimba*2 feltlead*3 celesta tapevibes*3",
    air: "vinyl*4 rain*3 sea*2 birds hum*2", form: "loop*6", pump: [0.12, 0.8], space: { room: 1.4, hall: 5, tone: 3400, shimmer: 0.1 },
    feel: feel(0.14, 0.72, 0.3, 0.44, 0.66, 0.24, 0.1), mix: { keys: 5, bass: -2, lead: 2, air: 3 }, voices: 4, words: "sleepy sleep sleeping asleep nap bedtime soft calm gentle quiet lullaby baby cozy warm night",
  },
  bossalofi: {
    genre: "lofi", name: "Bossa", blurb: "Nylon guitar on a slow afternoon",
    bpm: [74, 88], swing: [0.04, 0.16], scales: "major*5 dorian*4 minor*2", chords: "jazz*5 round*3 porch*3 stroll*3 float*2",
    kick: "bossa*8", kickSound: "ktape*5 kdust*3", clap: "rimbossa*8 rimclave*2", clapSound: "rimdust*6 rimlinn*2",
    hats: "brush*3 lofi*3", hatKit: "78*5 dust*3", open: "none*5 last", ride: 0, shaker: 0.85,
    perc: "bongos*3 none*3 tumbao2", bass: "bossa*8 stroll", bassSound: "upright*7 round*3",
    keys: "bossa*8 lazy2", keySound: "tapeguitar*8 lofikeys*2", lead: "motif*7 call*2", leadSound: "tapevibes*3 oohs*2 whistle*2 tapenylon*2 rhodeslead",
    air: "vinyl*4 birds*3 sea*2", form: "loop*4 tape*3", pump: [0.1, 0.5], space: { room: 0.9, hall: 2.8, tone: 4800, shimmer: 0 },
    feel: feel(0.38, 0.72, 0.52, 0.5, 0.4, 0.22, 0.12), mix: { keys: 6, bass: -2.5, lead: 3, hats: 1, air: 2 }, voices: 4, words: "bossa bossa_nova brazil brazilian latin sunny summer beach tropical happy joao_gilberto",
  },
  tapesoul: {
    genre: "lofi", name: "Tape soul", blurb: "Chopped soul record, warm and wobbly",
    bpm: [78, 90], swing: [0.24, 0.4], scales: "minor*6 major*4", chords: "soulturn*4 velvet*4 porch*3 tender*3 stroll*2",
    kick: "boombap2*5 boombap*3 lazy", kickSound: "kboom*4 kdust*4", clap: "lofi*4 ghosts*3", clapSound: "sdtape*5 sddust*3 cplinn*2",
    hats: "lofi2*4 lofi*3 hop", hatKit: "dust*5 linn*2 707", open: "last*3 none*3", ride: 0.05, shaker: 0.3,
    perc: "tamb*3 tamb8*3 bongos", bass: "boombap*4 walk*2 upright*3", bassSound: "round*5 upright*3 organ",
    keys: "chops*7 lazy2*2", keySound: "tapepiano*3 lofikeys*3 organ90*2 strings*2", lead: "chop*8 motif*2", leadSound: "voxhigh*4 vox*3 oohs*4",
    air: "vinyl*8 hum*2 airstrings", form: "tape*5 loop*2", pump: [0.4, 0.6], space: { room: 0.8, hall: 2.6, tone: 4000, shimmer: 0 },
    feel: feel(0.48, 0.58, 0.5, 0.78, 0.36, 0.54, 0.24), mix: { keys: 4.5, bass: -2, lead: 1.5, hats: 2 }, voices: 4, words: "soul soulful chopped sampled motown romantic sexy nostalgic vintage 70s knxwledge tape vhs",
  },
  chillwave: {
    genre: "lofi", name: "Chillwave", blurb: "Sun-bleached synths on an old cassette",
    bpm: [80, 96], swing: [0.06, 0.2], scales: "minor*5 major*4 mixolydian", chords: "skyline*3 sunset*3 tender*3 lift*2 float*3 epicshort*2",
    kick: "boombap*3 step*3 half*2", kickSound: "k808tight*3 kdust*3 klinn*2", clap: "two4*6 lofi*2", clapSound: "cplinn*3 sdlinn*2 sdtape*3 cp808*2",
    hats: "eights*3 lofi*3 sixteen", hatKit: "linn*4 808*2 dust*2", open: "last*3 one*2 none*2", ride: 0, shaker: 0.3,
    perc: "tamb8*2 none*3 blocks", bass: "lofi*3 boombap*3 octaves*2", bassSound: "analog*4 round*3 sub*2",
    keys: "hold*5 lazy*3 long*2", keySound: "haze*4 warm*4 filterdisco*2 lofikeys*2", lead: "motif*4 arp*4 loops", leadSound: "softpluck*4 whistle*3 hollow*2 tapevibes",
    air: "hum*3 sea*3 vinyl*2 airhalo*2", form: "loop*4 journey*2", pump: [0.5, 0.8], space: { room: 1.5, hall: 5, tone: 4200, shimmer: 0.12 },
    feel: feel(0.44, 0.66, 0.46, 0.4, 0.7, 0.42, 0.24), mix: { keys: 5, bass: -3, lead: 2, hats: 1 }, voices: 4, words: "chillwave vaporwave hazy dreamy sunset summer beach retro 80s vhs washed_out toro_y_moi",
  },
  // ================================================================ jungle
  jungle: {
    genre: "jungle", name: "Amen", blurb: "Chopped breaks at full speed over a slow, deep sub",
    bpm: [160, 168], swing: [0, 0.08], scales: "minor*6 dorian*2 phrygian", chords: "onefournine*3 stillnine*3 planed*3 still*2 dorianlift",
    kick: "amen*6 amen2*4 think*2", kickSound: "kbreak*7 k909tight*2 klinn", clap: "amen*6 amen2*4 think*2", clapSound: "sdbreak*7 sd909snap*2 sdlinn",
    hats: "ride*5 eights*3 hop*2", hatKit: "linn*4 dust*3 909", open: "none*3 one*2 last*2", ride: 0.3, shaker: 0.25,
    perc: "jungle*4 bongos*2 tamb8*2", bass: "jungle1*5 jungle2*4 jungle3*3", bassSound: "boom*4 sub*4 dubsub*3 reese*2",
    keys: "single*3 sync*2 hold*4 dub2*2", keySound: "rave*4 stab*2 strings*3 airpad*2 rhodes", lead: "chop*5 bells*2 none*2 call", leadSound: "voxhigh*4 vox*3 hoover softpluck siren",
    air: "vinyl*2 radio*2 airstrings*2 rain", form: "double*4 club*3 dubplate*2", pump: [0.15, 0.4], space: { room: 0.8, hall: 3.6, tone: 5200, shimmer: 0 },
    feel: feel(0.78, 0.42, 0.62, 0.6, 0.48, 0.55, 0.32), mix: { bass: 0.5, clap: 1.5, hats: -1 }, voices: 4, words: "amen oldschool rave 90s hardcore breakbeat_hardcore darkcore chopped goldie shy_fx dillinja lemon_d pressure",
  },
  ragga: {
    genre: "jungle", name: "Ragga", blurb: "Sirens, offbeat organ and a rude bass line",
    bpm: [158, 166], swing: [0.02, 0.1], scales: "minor*6 dorian*3", chords: "still*4 onefour*4 onefournine*2",
    kick: "amen*5 amen2*3 think*4", kickSound: "kbreak*6 k808tight*2 k909tight", clap: "amen*5 amen2*3 think*4", clapSound: "sdbreak*7 sd909snap*2",
    hats: "eights*4 ride*3 hop*2", hatKit: "linn*4 dust*3", open: "one*3 none*3", ride: 0.15, shaker: 0.4,
    perc: "jungle*5 bongos*4 tumbao2*2 agogo", bass: "jungle1*4 jungle2*5 dub1*2", bassSound: "boom*5 dubsub*4 organ*2 warp",
    keys: "skank*8 dub*2 single", keySound: "organ90*5 dubchord*3 stab*2", lead: "call*5 chop*4", leadSound: "siren*5 vox*3 voxhigh*3",
    air: "vinyl*3 radio*3 hum", form: "dubplate*5 double*3", pump: [0.15, 0.4], space: { room: 1.1, hall: 4.2, tone: 4600, shimmer: 0 },
    feel: feel(0.76, 0.5, 0.64, 0.66, 0.55, 0.5, 0.35), mix: { bass: 0.5, clap: 1.5, keys: 2, hats: -1 }, voices: 3, words: "ragga reggae dancehall dub soundsystem sound_system rude siren congo_natty general_levy m-beat jamaica",
  },
  atmospheric: {
    genre: "jungle", name: "Atmospheric", blurb: "Breaks far below a wide, warm sky",
    bpm: [158, 166], swing: [0, 0.08], scales: "minor*5 dorian*3 major lydian", chords: "onefournine*4 planed*3 stillnine*2 dorianlift*2 plagal float",
    kick: "amen2*4 think*4 amen*2", kickSound: "kbreak*5 k909tight*3 kdeep*2", clap: "think*4 amen2*4 amen*2", clapSound: "sdbreak*5 sdlinn*3 sd909",
    hats: "ride*5 eights*2 brush*2", hatKit: "dust*4 linn*3 909", open: "none*3 last*3", ride: 0.4, shaker: 0.4,
    perc: "jungle*3 bongos*2 none*3 drips*2", bass: "jungle3*5 jungle1*3 reese*2", bassSound: "sub*5 dubsub*5 boom*2",
    keys: "hold*9 lazy", keySound: "airpad*4 warm*4 strings*3 haze*2 choir*2 rhodes", lead: "bells*4 arp*3 motif*2 chop*2", leadSound: "fmbell*3 softpluck*3 rhodeslead*3 oohs*2 vibeslead*2",
    air: "airhalo*3 rain*2 sea*2 airstrings*2 birds", form: "journey*5 slow*2", pump: [0.12, 0.4], space: { room: 1.8, hall: 7, tone: 5600, shimmer: 0.12 },
    feel: feel(0.58, 0.55, 0.52, 0.5, 0.82, 0.22, 0.3), mix: { keys: 2, lead: 1, bass: -0.5, clap: 1 }, voices: 4, words: "atmospheric intelligent ambient dreamy floating lush deep ocean space jazzy ltj_bukem bukem omni_trio good_looking",
  },
  // ================================================================ drum and bass
  dnb: {
    genre: "dnb", name: "Rollers", blurb: "A two-step beat and a bass that never stops",
    bpm: [172, 176], swing: [0, 0.06], scales: "minor*6 phrygian*2 dorian", chords: "still*4 stillnine*3 onefour*3 planedup",
    kick: "roller*5 step*4 step4*2", kickSound: "k909tight*4 kbreak*3 k909", clap: "roller*5 two4*3 think", clapSound: "sd909snap*4 sdbreak*3 sd909big*2",
    hats: "roller*4 ride*4 offghost*2", hatKit: "909*5 606*2 linn", open: "none*4 one*2 off", ride: 0.4, shaker: 0.45,
    perc: "euclid*4 rims*2 tamb8*2", bass: "roller*7 reese*2 neuro*2", bassSound: "reese*5 sub*3 analog*2 round",
    keys: "dub2*3 single*2 techno*2 hold*2", keySound: "stab*3 dubchord*3 haze*2 hollowstab", lead: "seq*5 chop*2 bells*3", leadSound: "bleep*3 hollow*2 voxhigh*2 fmwood softpluck",
    air: "space*3 airbowed*2 hum*2 rain", form: "double*5 club*3", pump: [0.25, 0.4], space: { room: 0.8, hall: 3.4, tone: 5200, shimmer: 0 },
    feel: feel(0.78, 0.36, 0.58, 0.42, 0.45, 0.5, 0.25), mix: { bass: 1 }, voices: 3, words: "rollers roller rolling steppers two-step minimal tech metalheadz hospital fabric calibre dbridge driving",
  },
  liquid: {
    genre: "dnb", name: "Liquid", blurb: "Soul chords and piano gliding over fast drums",
    bpm: [172, 176], swing: [0, 0.08], scales: "minor*6 major*3", chords: "soulturn*3 velvet*3 epicshort*3 rainy*2 onefournine*2 round tender*2",
    kick: "step*5 roller*4 step4", kickSound: "k909tight*5 k909*2 kbreak*2", clap: "two4*3 roller*6", clapSound: "sd909*3 sd909snap*3 sdbreak*2 sdlinn",
    hats: "ride*4 roller*4 offghost*2", hatKit: "909*4 linn*3", open: "none*3 last*2 one*2", ride: 0.5, shaker: 0.55,
    perc: "tamb8*3 bongos*2 none*3 rims", bass: "reese*4 roller*2 dub1*3 jungle3*2", bassSound: "sub*5 round*3 reese*3",
    keys: "hold*3 lazy*3 piano2*2 deep2*2", keySound: "rhodes*4 pianohouse*4 strings*3 warm*3", lead: "chop*4 motif*4 arp*3", leadSound: "voxhigh*3 vox*2 rhodeslead*3 softpluck*3 oohs*2",
    air: "airstrings*3 airhalo*2 rain*2 vinyl", form: "journey*4 double*3 club", pump: [0.25, 0.45], space: { room: 1.2, hall: 5, tone: 5800, shimmer: 0.08 },
    feel: feel(0.66, 0.62, 0.56, 0.42, 0.62, 0.2, 0.16), mix: { keys: 2, lead: 1 }, voices: 4, words: "liquid soulful smooth jazzy emotional uplifting piano vocal summer beautiful dreamy high_contrast logistics netsky london_elektricity lenzman etherwood",
  },
  neuro: {
    genre: "dnb", name: "Neurofunk", blurb: "Growling machines and a cold, exact beat",
    bpm: [172, 178], swing: [0, 0.03], scales: "phrygian*5 minor*4 harmonic*2 locrian", chords: "still*4 power*4 neaplong*2 planedup*2",
    kick: "step2*3 step*4 step3*3", kickSound: "k909hard*3 k909driven*3 k909tight*3", clap: "two4*6 roller*2", clapSound: "sd909snap*4 sd909big*3 sdbreak*2",
    hats: "roller*3 offghost*3 broken*3", hatKit: "909*5 606*3", open: "none*4 one*2", ride: 0.3, shaker: 0.1,
    perc: "metalhit*3 euclid*3 glitch*4 poly*2 zaps", bass: "neuro*8 roller*2", bassSound: "neuro*7 reese*3 warp*2",
    keys: "none*4 single*2 dub2*2", keySound: "hollowstab*2 haze*2 stab", lead: "seq*5 none*3 call", leadSound: "bleep*4 hollow*2 hoover fmwood",
    air: "space*3 airbowed*3 hum*2", form: "double*5 tunnel*2 club*2", pump: [0.3, 0.35], space: { room: 0.7, hall: 3, tone: 4800, shimmer: 0 },
    feel: feel(0.88, 0.2, 0.62, 0.36, 0.38, 0.82, 0.5), mix: { bass: 1.5 }, voices: 3, words: "neuro neurofunk dark heavy techstep robotic machine cyberpunk aggressive noisia black_sun_empire phace mefjus ed_rush optical",
  },
  jumpup: {
    genre: "dnb", name: "Jump up", blurb: "Big wobbling bass made for a jumping crowd",
    bpm: [173, 177], swing: [0, 0.08], scales: "minor*6 phrygian*2 harmonic", chords: "still*6 power*3 onefour*2",
    kick: "step*4 step2*3 roller*3", kickSound: "k909*4 k909tight*3 k909driven", clap: "two4*7 roller*2", clapSound: "sd909snap*4 sd909big*4 cp909big",
    hats: "eights*3 ride*4 roller*2", hatKit: "909*5 linn", open: "none*3 off one*2", ride: 0.5, shaker: 0.15,
    perc: "none*3 rims*2 toms*2 euclid*2", bass: "jumpup*6 wobble*4 bassline*2", bassSound: "wobble*5 warp*4 neuro*3",
    keys: "single*3 stab2*2 none*2", keySound: "rave*4 stab*3", lead: "chop*4 call*3 none*2", leadSound: "voxhigh*3 siren*3 hoover*2 vox*2",
    air: "hum*2 radio*2 space", form: "double*6 dubplate*2", pump: [0.25, 0.4], space: { room: 0.7, hall: 2.8, tone: 5200, shimmer: 0 },
    feel: feel(0.9, 0.46, 0.52, 0.5, 0.32, 0.72, 0.42), mix: { bass: 1.5 }, voices: 3, words: "jump-up wobble wobbly dancefloor festival party rowdy banger hype chase_and_status pendulum andy_c hedex",
  },
  // ================================================================ trance
  trance: {
    genre: "trance", name: "Uplifting", blurb: "Supersaws, a long breakdown and hands in the air",
    bpm: [136, 140], swing: [0, 0.02], scales: "minor*8 harmonic", chords: "hands*5 epicshort*4 rush*3 epic*3 lift*2 fall",
    kick: "four*9", kickSound: "k909*5 k909driven*3 k909long", clap: "two4*8 push", clapSound: "cp909*5 cp909big*3 sd909snap",
    hats: "sixteen*4 offghost*3 roll", hatKit: "909*8", open: "off*9", ride: 0.6, shaker: 0.3,
    perc: "euclid*2 none*4 tamb*2 rims", bass: "rolling*5 trance*3 prog*3 offbeat*2", bassSound: "roller*5 analog*3 picked*2",
    keys: "gate*5 hold*4 gate2*2", keySound: "supersaw*8 strings*2 haze", lead: "arp*6 motif*6", leadSound: "anthem*6 trance*5 sawpluck",
    air: "airstrings*4 airchoir*3 airhalo*2", form: "journey*6 club*2", pump: [0.75, 0.85], space: { room: 1.4, hall: 6, tone: 6200, shimmer: 0.12 },
    feel: feel(0.82, 0.58, 0.62, 0.22, 0.68, 0.28, 0.12), mix: { keys: 2, lead: 2 }, voices: 4, words: "uplifting euphoric epic anthem anthemic supersaw supersaws festival hands_up emotional 90s armin armin_van_buuren tiesto paul_van_dyk ferry_corsten above_beyond sunrise",
  },
  progtrance: {
    genre: "trance", name: "Progressive trance", blurb: "A slow climb with a warm bass and a patient melody",
    bpm: [128, 134], swing: [0, 0.05], scales: "minor*8 harmonic major", chords: "epic*4 yearn*3 lift*3 hands*2 fall*2 sunset",
    kick: "four*8 push", kickSound: "k909*4 k909tight*3 k909long", clap: "two4*7 four*2", clapSound: "cp909*5 cp808*2 cplinn",
    hats: "offghost*4 sixteen*3 gallop", hatKit: "909*6 606*2", open: "off*7 late", ride: 0.4, shaker: 0.5,
    perc: "euclid*3 rims*2 blocks*2", bass: "prog*4 trance*3 offbeat*3 rolling*2", bassSound: "analog*4 roller*3 round*2 reese",
    keys: "hold*6 long*2 gate", keySound: "supersaw*3 haze*3 warm*3 strings*2", lead: "arp*7 motif*4", leadSound: "trance*5 sawpluck*3 softpluck*3 anthem",
    air: "airstrings*3 airhalo*3 sea", form: "journey*6 slow*2", pump: [0.65, 0.9], space: { room: 1.4, hall: 6, tone: 5600, shimmer: 0.12 },
    feel: feel(0.66, 0.58, 0.54, 0.28, 0.7, 0.22, 0.16), mix: { keys: 1.5, lead: 1.5 }, voices: 4, words: "progressive melodic deep smooth warm sunset beach balearic ibiza dreamy journey anjunabeats sasha chicane solarstone",
  },
  psytrance: {
    genre: "trance", name: "Psytrance", blurb: "A bass on every gap and sounds that twist",
    bpm: [140, 146], swing: [0, 0.01], scales: "phrygian*6 harmonic*3 minor*2", chords: "still*5 power*4 neaplong*2 planedup",
    kick: "four*9", kickSound: "k909tight*6 k909*3", clap: "two4*5 none*2 four", clapSound: "cp909dry*3 cp909*3 sd909snap*2",
    hats: "offghost*3 sixteen*4 off*2", hatKit: "909*7 606*2", open: "off*8", ride: 0.25, shaker: 0.15,
    perc: "zaps*3 blips*4 euclid*3 glitch*3 poly*2", bass: "psy*6 psy2*4", bassSound: "picked*6 roller*4",
    keys: "none*4 hold*2 sync", keySound: "haze*3 choir*2 stab", lead: "acid*5 seq*5 arp*2", leadSound: "acidlead*6 bleep*3 fmwood*2 hollow*2",
    air: "space*4 airbowed*2 wind", form: "tunnel*4 club*3 journey*2", pump: [0.45, 0.35], space: { room: 0.9, hall: 4, tone: 5400, shimmer: 0 },
    feel: feel(0.86, 0.34, 0.64, 0.2, 0.5, 0.52, 0.66), mix: { bass: 1, lead: 1 }, voices: 3, words: "psytrance psy psychedelic goa trippy alien forest full_on hypnotic astral infected_mushroom astrix vini_vici shpongle",
  },
  acidtrance: {
    genre: "trance", name: "Acid trance", blurb: "A 303 that climbs for minutes over soft strings",
    bpm: [134, 140], swing: [0, 0.03], scales: "minor*7 phrygian*2 harmonic", chords: "still*3 onefour*2 epic*3 rush*2 onesix*2",
    kick: "four*8 push", kickSound: "k909*6 k909driven*2", clap: "two4*6 push", clapSound: "cp909*5 sd909*2",
    hats: "sixteen*5 offghost*2", hatKit: "909*7", open: "off*8", ride: 0.5, shaker: 0.1,
    perc: "euclid*3 rims*2 toms none*2", bass: "acid*4 offbeat*4 rolling*2", bassSound: "acid*4 acidsq*2 roller*2",
    keys: "hold*7 gate*2", keySound: "strings*4 stringslow*3 haze*3 choir", lead: "acid*8 arp*3", leadSound: "acidlead*8 trance*3",
    air: "airstrings*3 airchoir*2 space*2", form: "journey*4 club*3 tunnel", pump: [0.6, 0.75], space: { room: 1.2, hall: 5, tone: 5600, shimmer: 0.05 },
    feel: feel(0.8, 0.44, 0.6, 0.26, 0.56, 0.56, 0.34), mix: { keys: 1, lead: 1 }, voices: 4, words: "acid 303 squelchy tb303 hardfloor union_jack art_of_trance raw classic berlin mfs",
  },
  // ================================================================ amapiano
  amapiano: {
    genre: "amapiano", name: "Log drum", blurb: "Shakers, soft chords and a bass drum that sings",
    bpm: [110, 115], swing: [0.06, 0.18], scales: "minor*6 dorian*3", chords: "onefournine*4 stillnine*3 stroll*2 planed*2 onefour*2",
    kick: "piano*5 piano2*3 four*2", kickSound: "kdeep*5 k909tight*3 k808tight*2", clap: "rimpiano*6 rimthree*3 rimclave*2", clapSound: "rim909*4 rim808*3 rimlinn*2",
    hats: "offghost*4 off*3 minimal*2", hatKit: "909*4 808*3", open: "none*4 one*2 two", ride: 0.05, shaker: 0,
    perc: "yanos*8 yanos2*5 tumbao*2", bass: "log1*5 log2*5 log3*3 log4*3", bassSound: "logdrum*9 logdark*2",
    keys: "hold*3 deep3*3 piano4*3 lazy*2", keySound: "rhodes*5 warm*3 airpad*2 pianohouse*2 organ90", lead: "motif*4 call*3 chop*4", leadSound: "whistle*3 voxhigh*3 vox*2 rhodeslead*3 oohs*2",
    air: "airhalo*2 airstrings*2 vinyl*2 hum", form: "journey*3 club*4 slow*2", pump: [0.25, 0.6], space: { room: 1.1, hall: 4.4, tone: 5200, shimmer: 0 },
    feel: feel(0.58, 0.54, 0.6, 0.68, 0.56, 0.24, 0.22), mix: { perc: 4, bass: 1 }, voices: 4, words: "log_drum piano shaker shakers south_african africa summer party groovy kabza kabza_de_small maphorisa dj_maphorisa tyla uncle_waffles scorpion_kings",
  },
  privateschool: {
    genre: "amapiano", name: "Private school", blurb: "Jazz chords and live keys, late in the evening",
    bpm: [108, 113], swing: [0.08, 0.22], scales: "minor*4 dorian*4 major*3", chords: "stroll*4 onefournine*4 soul*2 jazz*3 round*2 float*2",
    kick: "piano2*4 four*4 piano*2", kickSound: "kdeep*7 k909tight*2", clap: "rimpiano*5 rimclave*3 rimthree*2", clapSound: "rimlinn*4 rim909*3 rim808*2",
    hats: "offghost*3 brush*3 off*2", hatKit: "808*4 78*2 909*2", open: "none*5 last", ride: 0.1, shaker: 0,
    perc: "yanos*6 yanos2*6 bongos*2", bass: "log4*4 log1*4 log3*3 deep2*2", bassSound: "logdrum*6 round*3 upright*2",
    keys: "deep3*3 lazy2*3 deep*3 piano4*2", keySound: "rhodes*7 vibes*2 pianohouse*3 felt*2", lead: "motif*6 bells*2 chop*2", leadSound: "rhodeslead*4 nylon*3 whistle*3 vibeslead*2 oohs*2",
    air: "airstrings*3 airhalo*2 rain vinyl*2", form: "journey*4 slow*4", pump: [0.18, 0.6], space: { room: 1.3, hall: 5, tone: 5000, shimmer: 0.05 },
    feel: feel(0.44, 0.62, 0.52, 0.72, 0.64, 0.14, 0.2), mix: { keys: 2, perc: 4, bass: 0.5 }, voices: 4, words: "private-school jazzy soulful smooth deep elegant romantic chill relaxed warm saxophone kelvin_momo sunday lounge",
  },
  sgija: {
    genre: "amapiano", name: "Sgija", blurb: "Dark, stripped down and all about the log drum",
    bpm: [112, 117], swing: [0.04, 0.14], scales: "phrygian*4 minor*5", chords: "still*5 stillnine*2 neaplong*2 power*2",
    kick: "piano*5 four*4", kickSound: "k909tight*4 k909*3 k808tight*2", clap: "rimpiano*4 rimthree*4 two4", clapSound: "rim909*4 rim808*4",
    hats: "off*4 offghost*3 broken*2", hatKit: "909*5 808*2", open: "none*4 two*2", ride: 0, shaker: 0,
    perc: "yanos*7 yanos2*3 euclid*3 toms2*2", bass: "log2*6 log1*4 log3*3", bassSound: "logdark*7 logdrum*3",
    keys: "none*2 dub2*3 single*3 hold*2", keySound: "dubchord*3 haze*3 hollowstab*2 organ90", lead: "call*4 seq*3 chop*3 none*2", leadSound: "whistle*2 siren*2 bleep*2 vox*3 fmwood*2",
    air: "airbowed*3 space*2 hum*2", form: "tunnel*4 club*4", pump: [0.3, 0.55], space: { room: 1, hall: 4.2, tone: 4600, shimmer: 0 },
    feel: feel(0.7, 0.26, 0.62, 0.62, 0.48, 0.52, 0.42), mix: { bass: 1, perc: 4 }, voices: 3, words: "sgija dark hard heavy minimal raw warehouse quantum bacardi tribal busta_929",
  },
};

/** Which drum machine sounds make up a hat kit. */
export const HAT_KITS: Record<string, { closed: string; short: string; open: string; ride: string }> = {
  "909": { closed: "hh909", short: "hh909tick", open: "oh909", ride: "rd909" },
  "808": { closed: "hh808", short: "hh808tick", open: "oh808", ride: "rd909" },
  "606": { closed: "hh606", short: "hh606", open: "oh606", ride: "rd909" },
  "707": { closed: "hh707", short: "hh707", open: "oh707", ride: "rd909" },
  "78": { closed: "hh78", short: "hh78", open: "oh78", ride: "rd909" },
  linn: { closed: "hhlinn", short: "hhlinn", open: "ohlinn", ride: "rd909" },
  dust: { closed: "hhdust", short: "hhdust", open: "ohlinn", ride: "rd909long" },
  noise: { closed: "hiss", short: "hiss", open: "hisslong", ride: "rd909" },
};

/** "four*6 push*2 double" as weights. */
export function weights(text: string): Record<string, number> {
  return Object.fromEntries(text.split(" ").map((t) => {
    const [id, w] = t.split("*");
    return [id, Number(w ?? 1)];
  }));
}

/** "Deep" alone says little, "Deep house" says it all. */
export function styleTitle(id: string): string {
  const s = STYLES[id];
  if (!s) return id;
  return /house|techno|ambient|garage|touch|jungle|trance|amapiano/i.test(s.name) ? s.name : `${s.name} ${GENRE_NAMES[s.genre]}`;
}

export const stylesOf = (genre: Genre) => Object.keys(STYLES).filter((id) => STYLES[id].genre === genre);
