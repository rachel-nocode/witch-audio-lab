// The parts of Strudel this app touches. The packages ship without types.
declare module "superdough" {
  type Value = Record<string, any>;
  interface Voice {
    node: AudioNode;
    nodes?: Record<string, AudioNode[]>;
    stop?: (t: number) => void;
  }
  type Trigger = (t: number, value: Value, onended: () => void, cps: number) => Voice | undefined | Promise<Voice | undefined>;
  export function registerSound(key: string, onTrigger: Trigger, data?: object): void;
  export function registerSynthSounds(): void;
  export function registerZZFXSounds(): void;
  export function getSound(key: string): { onTrigger: Trigger; data: object } | undefined;
  export function superdough(value: Value, t: number, duration: number, cps: number, cycle: number): Promise<void>;
  export function initAudio(o?: { maxPolyphony?: number; disableWorklets?: boolean }): Promise<void>;
  export function setAudioContext(ac: BaseAudioContext): BaseAudioContext;
  export function getAudioContext(): AudioContext;
  export function setSuperdoughAudioController(c: unknown): void;
  export function getADSRValues(v: (number | undefined)[], curve?: string, defaults?: number[]): [number, number, number, number];
  export function getParamADSR(p: AudioParam, a: number, d: number, s: number, r: number, min: number, max: number, begin: number, end: number, curve?: string): void;
  export function getPitchEnvelope(p: AudioParam, value: Value, t: number, end: number): void;
  export function getVibratoOscillator(p: AudioParam, value: Value, t: number): { stop: (t?: number) => void; nodes: Record<string, AudioNode[]> } | undefined;
  export function getFrequencyFromValue(value: Value, defaultNote?: number): number;
  export function applyFM(p: AudioParam, value: Value, begin: number): { stop: (t: number) => void; nodes: Record<string, AudioNode[]> };
  export function noteToMidi(note: string): number;
  export const samples: unknown;
  export const aliasBank: unknown;
  export const setMaxPolyphony: (n: number) => void;
}
declare module "@strudel/core" {
  export interface Fraction {
    valueOf(): number;
  }
  export interface Hap {
    whole: { begin: Fraction; end: Fraction };
    part: { begin: Fraction; end: Fraction };
    value: any;
    duration: Fraction;
    /** Where the note stops, its `clip` counted in. */
    endClipped: Fraction;
    context: { locations?: { start: number; end: number }[] };
    hasOnset(): boolean;
  }
  export interface Pattern {
    queryArc(begin: number, end: number, controls?: object): Hap[];
    p(id: string): Pattern;
    [method: string]: any;
  }
  export const Pattern: { prototype: Pattern };
  export const silence: Pattern;
  export function stack(...p: unknown[]): Pattern;
  export function pure(v: unknown): Pattern;
  export function reify(v: unknown): Pattern;
  export function evalScope(...m: unknown[]): Promise<unknown>;
  export function setTime(fn: () => number): void;
  export function noteToMidi(note: string): number;
}
declare module "@strudel/mini" {
  export function miniAllStrings(): void;
}
declare module "@strudel/tonal";
declare module "@strudel/transpiler" {
  /** A piece of the syntax tree, loosely typed. */
  export interface TranspilerNode { type: string; [part: string]: any }
  export function transpiler(code: string, options?: object): { output: string; miniLocations?: number[][] };
  export function registerTranspilerPlugin(plugin: { walk: () => { leave: (this: { replace: (n: TranspilerNode) => void }, node: TranspilerNode) => boolean } }): void;
}
declare module "@breezystack/lamejs" {
  export class Mp3Encoder {
    constructor(channels: number, sampleRate: number, kbps: number);
    encodeBuffer(l: Int16Array, r?: Int16Array): Uint8Array;
    flush(): Uint8Array;
  }
}
declare const __ARTIFACT__: boolean;
