import { BIOMES, hash } from "./biomes";

export type Light = "day" | "dusk" | "night";
/** Ustawienia świata ze startu. Dotyczą tylko wyglądu, więc trzymamy je w oknie, a nie w pliku ustawień. */
export interface Mood {
  land: "profile" | "random" | number; time: "theme" | "real" | Light; arrive: "random" | "run" | "drop" | "none"; reveal: "random" | "wave" | "focus" | "light";
  sound: "off" | "nature" | "music"; volume: number; foxes: boolean; friends: boolean; lite: boolean;
}
const START: Mood = { land: "profile", time: "theme", arrive: "random", reveal: "random", sound: "off", volume: 50, foxes: true, friends: true, lite: false };
export const LANDS = ["Łąka", "Pustynia", "Śnieg", "Wiśniowy gaj", "Nether", "Dżungla"];

export const loadMood = (): Mood => { try { return { ...START, ...JSON.parse(localStorage.getItem("swiat") ?? "{}") }; } catch { return START; } };
export const saveMood = (m: Mood) => localStorage.setItem("swiat", JSON.stringify(m));

export function lightOf(time: Mood["time"], night: boolean, now = new Date()): Light {
  if (time === "theme") return night ? "night" : "day";
  if (time !== "real") return time;
  const h = now.getHours() + now.getMinutes() / 60;
  return h < 5.5 || h >= 20.5 ? "night" : h < 7.5 || h >= 18 ? "dusk" : "day";
}
const roll = Math.floor(Math.random() * BIOMES.length);
/** Ziarno świata. Dla wybranej krainy szukamy takiego, z którego ona wychodzi. */
export function seedOf(id: string, land: Mood["land"]) {
  if (land === "profile") return id;
  const want = land === "random" ? roll : land;
  for (let i = 0; ; i++) if (hash(`${id}/${i}`) % BIOMES.length === want) return `${id}/${i}`;
}
