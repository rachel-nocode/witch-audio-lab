// Working titles.
import type { Genre } from "../types.ts";
import type { Dice } from "./dice.ts";

const WORDS: Record<Genre, [string[], string[]]> = {
  techno: [
    ["Concrete", "Sodium", "Carbon", "Vacuum", "Signal", "Iron", "Neon", "Voltage", "Chrome", "Static", "Black", "Copper", "Turbine", "Cold", "Red", "Zero", "Silent", "Phase", "Hollow", "Basalt"],
    ["Lung", "Tunnel", "Relay", "Corridor", "Engine", "Shift", "Ritual", "Vector", "Furnace", "Border", "Pulse", "Mass", "Circuit", "Reactor", "Weight", "Terminal", "Drift", "Kiln", "Orbit", "Method"],
  ],
  house: [
    ["Velvet", "Amber", "Late", "Golden", "Paper", "Sugar", "Silk", "Sunday", "Corner", "Violet", "Honey", "Slow", "Marble", "Summer", "Lucky", "Second", "Soft", "Blue", "Rooftop", "Mirror"],
    ["Room", "Hour", "Smoke", "Avenue", "Receipt", "Lemonade", "Hotel", "Fever", "Letters", "Window", "Basement", "Garden", "Taxi", "Season", "Parade", "Balcony", "Disco", "Neighbor", "Holiday", "Floor"],
  ],
  ambient: [
    ["Glass", "Salt", "Distant", "Pale", "Morning", "Frozen", "Quiet", "Lunar", "Moss", "Winter", "Open", "Half", "Tidal", "Northern", "Weightless", "Paper", "Low", "Faded", "First", "Deep"],
    ["Harbor", "Meadow", "Lantern", "Snow", "Shore", "Atlas", "Field", "Aurora", "Window", "Lake", "Orchard", "Horizon", "Feather", "Observatory", "Valley", "Lighthouse", "Cloud", "Breath", "Glacier", "Rain"],
  ],
};

export function nameSong(genre: Genre, dice: Dice): string {
  const [a, b] = WORDS[genre];
  const first = dice.pick(a);
  const second = dice.pick(b.filter((w) => w !== first));
  return `${first} ${second}`;
}
