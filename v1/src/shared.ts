import * as THREE from "three";
import type { Engine, Input } from "./engine"; import type { Sound } from "./audio"; import type { Hud } from "./hud"; import type { Gear } from "./gear";
export interface Ctx { engine: Engine; input: Input; audio: Sound; hud: Hud; diff: number; hero: "pim" | "brannock"; god: boolean; gear: Gear }
export interface Mode {
  scene: THREE.Scene; done: "" | "win" | "lose"; score: number; kills: number; time: number; accuracy: number; health: number;
  update(dt: number): void; draw(g: CanvasRenderingContext2D, w: number, h: number): void; dispose(): void; cheat(): void;
}
export type Who = "pim" | "brannock" | "umbra";
export type MissionId = "firstlight" | "rooftop" | "northern" | "thunderhead" | "foundry" | "ironcrawl" | "coilwyrm";
export interface Mission { id: MissionId; name: string; kind: "JET BATTLE" | "ON FOOT"; place: string; brief: [Who, string][]; goal: string; par: number }
export const MISSIONS: Mission[] = [
  { id: "firstlight", name: "First Light", kind: "JET BATTLE", place: "Port Meridian · sunset", par: 10000, goal: "Shoot down three waves of raider drones.",
    brief: [["pim", "Drones over the harbour, and the city guard is still finding its boots. The jet is fuelled."], ["brannock", "Kid, bring my ship back with the paint on it this time."], ["umbra", "Two mechanics in a homemade jet. How charming. Darts, remove them."]] },
  { id: "rooftop", name: "Rooftop Siege", kind: "ON FOOT", place: "Beacon Tower · night rain", par: 5000, goal: "Protect the relay beacon through four assaults.",
    brief: [["brannock", "That relay runs every siren in the city. They cut it, nobody hears the next raid coming."], ["pim", "So we stand on a wet roof and argue with robots. Best job in the world."]] },
  { id: "northern", name: "Northern Lights", kind: "JET BATTLE", place: "The Pale Reach · polar night", par: 20000, goal: "Escort three mercy airships. At least one must survive.",
    brief: [["pim", "The Petrel, the Fulmar and the Kittiwake. Medicine for the northern towns, and Umbra wants it sunk."], ["brannock", "New bugs out there. Stingers blow up on whatever they touch. Lancers shoot from a mile off."], ["umbra", "Cold places are so quiet. Let us keep it that way."]] },
  { id: "thunderhead", name: "Thunderhead", kind: "JET BATTLE", place: "The Sable Strait · storm", par: 15000, goal: "Break the shield emitters, then destroy the fortress core.",
    brief: [["umbra", "Behold the Gallowmere: ten thousand tons of patience, now exhausted."], ["pim", "Four emitters feeding one shield. Pop those and the core is naked."], ["brannock", "Mind the guns on top. And the ones underneath. Actually, mind all of it."]] },
  { id: "foundry", name: "The Foundry", kind: "ON FOOT", place: "Umbra's works · underground", par: 8000, goal: "Wreck three reactors and defeat the Warden.",
    brief: [["pim", "Found where the drones are born. Three reactors, one very large doorman."], ["brannock", "Watch the melt channels. Dash across, don't paddle."]] },
  { id: "ironcrawl", name: "Ironcrawl", kind: "JET BATTLE", place: "Redwater Canyon · midday", par: 13500, goal: "Destroy the armoured train before it reaches Saltglass.",
    brief: [["brannock", "She's an armoured land-train, two hundred paces of guns on wheels, and she's headed for a town of glassblowers."], ["pim", "Then we go down into the canyon with her. Low, fast, and mind the floating mines."], ["umbra", "The Ironcrawl keeps to a timetable, my dears. Do try to be punctual."]] },
  { id: "coilwyrm", name: "Eye of the Coil", kind: "JET BATTLE", place: "Port Meridian · midnight", par: 13000, goal: "Shatter the Coilwyrm's power nodes, then strike the head.",
    brief: [["umbra", "You broke my toys, so I have built something that bites back. Rise, Coilwyrm!"], ["pim", "It's longer than Harbour Street. Amber nodes down the spine, see them?"], ["brannock", "Then let's go pull its teeth. Together."]] },
];
