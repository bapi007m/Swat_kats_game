# TALON AND WRECKER: Storm over Port Meridian

An original 3D action game built with Bun, TypeScript and Three.js. Talon, a red panda
pilot, and Wrecker, a badger gunner, defend a harbour city from Regent Umbra's machines.

    bun install
    bun run dev      # http://localhost:3000
    bun run build    # static site in dist/
    bun run check    # type-check

## Missions

1. First Light: jet battle over the city at sunset
2. Rooftop Siege: on foot, protect the relay
3. Northern Lights: jet battle, escort three airships
4. Thunderhead: jet battle against a sky fortress
5. The Foundry: on foot, three reactors and the Warden
6. Ironcrawl: jet battle, stop an armoured train in a canyon
7. Eye of the Coil: jet battle against the Coilwyrm

## Hangar

Every mission score, won or lost, is added to a balance. Spend it on eight jet upgrades with three
levels each. Weapons: cannons, missile racks, warheads, Tempest Pulse. Armour: hull plating, shield,
shield recharge, crash frame. Fitted parts show on the jet. Prices and values are in `src/gear.ts`.

## Code

- `src/jet.ts` the jet: paint, cockpit, moving parts, exhaust
- `src/gear.ts` upgrades, `src/hangar.ts` the hangar scene
- `src/flight.ts` jet battles, `src/ground.ts` on-foot missions
- `src/models.ts` all models, `src/world.ts` sky, city, forests, sea and weather, `src/fx.ts` effects
- `src/audio.ts` synthesised sound and music, `src/hud.ts` HUD, `src/main.ts` menus and game flow
- `src/shared.ts` mission list and dialogue

There are no image, model or audio files: everything is generated in code.
Add `#debug` to the address for the test hooks on `window.game`.
# Swat_kats_game
