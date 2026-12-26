// The three choirs, and the rooms they sing in.
import type { Character } from "./voice.ts";

export interface Kind extends Character {
  id: string;
  name: string;
  /** How many semitones they sing above the stage. */
  up: number;
}

export const CHOIRS: Kind[] = [
  { id: "ghosts", name: "Ghosts", up: 0, size: 1, breath: 0.42, waver: 26, apart: 11 },
  { id: "angels", name: "Angels", up: 12, size: 1.14, breath: 0.24, waver: 18, apart: 8 },
  { id: "monks", name: "Monks", up: -12, size: 0.84, breath: 0.16, waver: 9, apart: 6 },
];

export interface Place {
  id: string;
  name: string;
  /** How much goes into the room and into the echo, 0 to 1. */
  room: number;
  echo: number;
}

/** Time of the echo in sixteenths. */
export const ECHO_TIME = 6;
export const PLACES: Place[] = [
  { id: "near", name: "Near", room: 0.15, echo: 0 },
  { id: "hall", name: "Hall", room: 0.5, echo: 0 },
  { id: "fog", name: "Fog", room: 0.8, echo: 0.35 },
];

/** Finds one by its id. The first one stands in for what is not there. */
export const byId = <T extends { id: string }>(list: T[], id: string): T => list.find((x) => x.id === id) ?? list[0]!;
