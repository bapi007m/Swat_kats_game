/** Jet upgrades: what they cost, what they change, and how the hangar describes them. */
export type GearId = "guns" | "racks" | "warheads" | "pulse" | "hull" | "shield" | "cycler" | "frame";
export type Gear = Record<GearId, number>;
export interface Upgrade { id: GearId; group: "Weapons" | "Armour"; name: string; cost: [number, number, number]; text: (level: number) => string }
export const MAX = 3;
// One value per level; level 0 is the jet as first built.
const T = {
  gun: [6.5, 7, 7.6, 8.3], ammo: [8, 9, 10, 12], reload: [2.2, 2.05, 1.9, 1.7], missile: [48, 53, 59, 66],
  pulse: [90, 105, 120, 140], reach: [380, 410, 440, 480], hull: [100, 108, 117, 130], shield: [60, 66, 73, 82],
  wait: [4, 3.7, 3.4, 3], regen: [11, 12, 13.5, 15.5], crash: [1, 0.85, 0.7, 0.55],
};
export type Stats = { [K in keyof typeof T]: number };
export function stats(g: Gear): Stats {
  const v = (k: keyof typeof T, id: GearId) => T[k][g[id]]!;
  return { gun: v("gun", "guns"), ammo: v("ammo", "racks"), reload: v("reload", "racks"), missile: v("missile", "warheads"), pulse: v("pulse", "pulse"), reach: v("reach", "pulse"), hull: v("hull", "hull"), shield: v("shield", "shield"), wait: v("wait", "cycler"), regen: v("regen", "cycler"), crash: v("crash", "frame") };
}
export const UPGRADES: Upgrade[] = [
  { id: "guns", group: "Weapons", name: "Cannons", cost: [6000, 14000, 27000], text: l => `${T.gun[l]} damage a shot` },
  { id: "racks", group: "Weapons", name: "Missile racks", cost: [5000, 12000, 22000], text: l => `${T.ammo[l]} missiles, ${T.reload[l]} s reload` },
  { id: "warheads", group: "Weapons", name: "Warheads", cost: [5000, 12000, 22000], text: l => `${T.missile[l]} damage a missile` },
  { id: "pulse", group: "Weapons", name: "Tempest Pulse", cost: [4500, 10000, 19000], text: l => `${T.pulse[l]} damage, ${T.reach[l]} m reach` },
  { id: "hull", group: "Armour", name: "Hull plating", cost: [6000, 14000, 27000], text: l => `${T.hull[l]} hull` },
  { id: "shield", group: "Armour", name: "Shield", cost: [5000, 12000, 22000], text: l => `${T.shield[l]} shield` },
  { id: "cycler", group: "Armour", name: "Shield recharge", cost: [4500, 10000, 19000], text: l => `${T.regen[l]} a second, after ${T.wait[l]} s` },
  { id: "frame", group: "Armour", name: "Crash frame", cost: [4000, 9000, 17000], text: l => l ? `${Math.round((1 - T.crash[l]!) * 100)}% less crash damage` : "Full crash damage" },
];
/** Accepts anything from storage and returns a safe set of levels. */
export function cleanGear(raw: unknown): Gear {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(UPGRADES.map(u => { const n = Number(r[u.id]); return [u.id, Number.isFinite(n) ? Math.min(MAX, Math.max(0, Math.floor(n))) : 0]; })) as Gear;
}
