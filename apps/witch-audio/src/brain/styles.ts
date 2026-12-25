// What makes each style sound like itself. Lists are weighted: "four*6 push*2" picks
// four three times as often as push.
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
    feel: feel(0.74, 0.42, 0.55, 0.45, 0.32, 0.62, 0.35), mix: { bass: 1.5, lead: -1 }, voices: 3, words: "acid 303 squelch squelchy tb303 chicago rave psychedelic goa psytrance phuture",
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
    feel: feel(0.66, 0.48, 0.55, 0.3, 0.62, 0.32, 0.18), mix: { keys: 1, lead: 1.5 }, voices: 4, words: "melodic emotional afterlife epic cinematic arpeggio arp uplifting euphoric sunrise trance dreamy tale_of_us anyma bicep jon_hopkins",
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
    genre: "house", name: "Garage", blurb: "Skipping two-step with chopped vocals",
    bpm: [130, 135], swing: [0.22, 0.36], scales: "minor*5 dorian*3", chords: "onesix*3 velvet*3 onefournine*3 soulturn*2 yearn*2",
    kick: "step*4 step2*5", kickSound: "k909tight*4 k909*2 klinn*2", clap: "garage*4 two4*3 ghosts*3", clapSound: "sd909snap*3 cp909*2 sdlinn*2 rim909",
    hats: "skip*6 skip2*2 shuffle*2", hatKit: "909*4 linn*3", open: "skip*3 one*2 last*2", ride: 0.05, shaker: 0.4,
    perc: "rims*3 blocks*3 bongos*2 tamb8", bass: "garage1*4 garage2*4 garage3*3", bassSound: "organ*4 sub*3 reese*3 fmbass",
    keys: "garage*4 garage2*4 push*2 deep2", keySound: "organ90*4 rhodes*3 stab*3", lead: "chop*7 motif*2", leadSound: "vox*7 oohs*2 vibeslead",
    air: "vinyl*2 rain airhalo none", form: "club*3 double*3", pump: [0.3, 0.5], space: { room: 0.9, hall: 3.2, tone: 6000, shimmer: 0 },
    feel: feel(0.66, 0.5, 0.52, 0.85, 0.4, 0.3, 0.25), voices: 4, words: "garage uk_garage ukg future_garage speed_garage 2-step two-step skippy shuffle london burial disclosure fred_again",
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
    feel: feel(0.46, 0.5, 0.46, 0.62, 0.46, 0.5, 0.2), mix: { keys: 1, lead: 1 }, voices: 4, words: "lofi lo-fi dusty nostalgic tape worn vhs sad lonely rainy cozy bedroom outsider_house mall_grab ross_from_friends",
  },
  progressive: {
    genre: "house", name: "Progressive", blurb: "Slow builds, wide pads, rolling bass",
    bpm: [120, 125], swing: [0.02, 0.1], scales: "minor*6 dorian*3", chords: "epic*3 fall*3 onesix*3 yearn*2 dorianlift*2",
    kick: "four*8 push", kickSound: "k909*3 k909long*3 k909tight", clap: "two4*6 four", clapSound: "cp909*3 cp808*3 cplinn",
    hats: "offghost*3 sixteen*3", hatKit: "909*5 808", open: "off*8", ride: 0.35, shaker: 0.6,
    perc: "euclid*2 tumbao2*2 rims*2 blocks*2 bongos", bass: "prog*5 offpush*3 rolling*2 deep3", bassSound: "analog*4 reese*3 round*2",
    keys: "hold*5 long*2 push*2", keySound: "haze*3 warm*3 strings*2 airpad*2", lead: "arp*6 motif*4 bells", leadSound: "softpluck*4 sawpluck*2 trance*2 kalimba",
    air: "airhalo*3 airstrings*2 sea", form: "journey*6", pump: [0.6, 0.9], space: { room: 1.2, hall: 5.5, tone: 5400, shimmer: 0.12 },
    feel: feel(0.6, 0.58, 0.54, 0.4, 0.62, 0.22, 0.15), mix: { keys: 1, lead: 0.5 }, voices: 4, words: "progressive sunset beach open-air wide journey balearic tropical island road_trip melodic emotional cinematic epic anthemic uplifting euphoric dreamy dream_house trance eric_prydz deadmau5",
  },
  afro: {
    genre: "house", name: "Afro", blurb: "Woven percussion under a simple melody",
    bpm: [118, 123], swing: [0.06, 0.18], scales: "minor*5 dorian*4 phrygian", chords: "onefour*3 onesix*2 still*3 onefive*2 dorianlift",
    kick: "four*6 tribal*3", kickSound: "k909tight*3 kdeep*3 k909", clap: "rimclave*4 rimthree*3 two4*2", clapSound: "rim808*3 rim909*3 rimlinn*2",
    hats: "gallop*3 offghost*2 sixteen", hatKit: "808*3 909*2 78", open: "off*4 two", ride: 0.1, shaker: 0.9,
    perc: "afro*6 tumbao*4 talk*5 agogo*4 bongos*3 cascara*2", bass: "afro1*5 deep3*3 steps", bassSound: "sub*4 round*4 analog",
    keys: "hold*3 dub2*2 charleston*2 none", keySound: "warm*3 rhodes*2 choir*2 airpad", lead: "motif*5 arp*3 call*3", leadSound: "kalimba*5 marimba*4 nylon*2 oohs*2 koto",
    air: "airchoir*3 wind birds*2 airhalo", form: "journey*4 club*2", pump: [0.4, 0.7], space: { room: 1.1, hall: 4.6, tone: 5400, shimmer: 0 },
    feel: feel(0.6, 0.52, 0.72, 0.68, 0.5, 0.18, 0.22), mix: { perc: 2 }, voices: 3, words: "afro african latin tribal organic amapiano gqom percussion drums jungle desert kalimba marimba shamanic primal black_coffee",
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
    feel: feel(0.42, 0.55, 0.45, 0.5, 0.75, 0.22, 0.4), mix: { bass: -3, keys: 2, lead: 1, air: 2 }, voices: 4, words: "ambient_techno ambient_house idm aphex_twin boards_of_canada autechre selected_ambient_works braindance electronica downtempo trip_hop hip_hop hip-hop hypnotic glitchy four_tet tycho bonobo moby orbital orb klf",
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
  return /house|techno|ambient|garage|touch/i.test(s.name) ? s.name : `${s.name} ${s.genre}`;
}

export const stylesOf = (genre: Genre) => Object.keys(STYLES).filter((id) => STYLES[id].genre === genre);
