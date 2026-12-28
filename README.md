# PERCEPTRON

Two original 3D action games in one site, built with Bun, TypeScript and Three.js. Talon, a red panda
pilot, and Wrecker, a badger who builds things, protect the harbour metropolis of Mega Maze City.

    bun install
    bun run dev      # http://localhost:3000
    bun run build    # static site in dist/
    bun run check    # type-check

The start page lets you choose a version:

- **Version 1, Talon and Wrecker: Storm over Port Meridian** (`/v1/`): the first game (once called Halcyon). Only its title and the names of its heroes have changed. See `v1/README.md`.
- **Version 2, Perceptron: The Night the Light Went Out** (`/v2/`): Part One, a story set before version 1.

Each version keeps its own saved progress. Version 2 imports the engine, sound, sky and effects from
`v1/src`, so a change there affects both games.

## Version 2 chapters

1. Nobody's Scrap: motorcycle, collect parts across the city
2. First Wings: jet, test flight and first battle
3. The Paper Fox: motorcycle, chase Pleat, who vanishes, multiplies, shrinks and grows
4. Lantern Marsh: hovercraft, rescue the crews and sink Baron Sedge's gunboat
5. Volcanic Panic: jet, 19 km out to Emberwake Island, choose whom to save first, then stop the giant Volcana before it feeds on the city's nuclear plant
6. Under the Streets: Diggertron, silence Dr. Thrum's resonators and outrun the hot springs
7. The Candlemaker: jet, into the past and a burnt future with Old Tallow
8. The Long Dark: jet, the Great Candle and the flight home
9. The Thirst: jet, stop the alien Badsurat stealing the sea, then chase him into space and free the ship he stole

"Explore Mega Maze City" is free roam by jet, motorcycle, hovercraft or Diggertron. The Diggertron can drive (and drill) through the city, dig freely underneath it, or fight waves of borers. Whatever the jet or the Diggertron hits, breaks: buildings, trains, planes, ships, cars and trees (not the heroes' own junkyard). The city is whole again on the next visit. The jet can go supersonic (B) and, in
free roam, fold out four space engines (N) to orbit Earth, visit the Moon and planets, and return.
Chapters open one after another. To play any chapter, and visit the Watch Tower, whenever you like, turn on "Play any level" in the main menu. Chapters won ahead of the story keep their score but unlock nothing.

Finishing chapter 9 adds the Watch Tower, a space station in orbit: dock with G, walk about and meet its crew.

Missiles: SEEKER for fast fliers, HAMMER for armour, HAIL for swarms, HUSH for shields. V takes
Wrecker's suggestion. The jet also has the Nova Lance (L): lock on to one target, press F, and one hit destroys it.

## Version 2 code

- `v2/src/story.ts` chapters, cutscenes and dialogue; `cine.ts` plays the cutscenes
- `v2/src/wreck.ts` what happens when the jet shoots the city: damage, collapses, crashes, fire and rubble
- `v2/src/city.ts` the city; `moods.ts` skies and light
- `v2/src/airport.ts` the airport's ground, terminals, fence and ground crew; `airliners.ts` the passenger jets; `timetable.ts` gates, taxi routes and the 15-minute flight schedule
- `v2/src/island.ts` Emberwake Island, its volcano and people; `volcana.ts` the giant (the mission itself is in `air.ts`)
- `v2/src/stage.ts` missiles, enemies, damage and HUD shared by every chapter
- `v2/src/nova.ts` the Nova Lance: targeting, flight, blast and its HUD
- `v2/src/air.ts` jet: flying, hovering, landing, both takeoffs, diving and flying in and out of the hangar; `ride.ts` motorcycle and hovercraft, `dig.ts` Diggertron
- `v2/src/space.ts` space mode: flight, orbit, asteroids, raiders and re-entry; `heavens.ts` stars, Earth and planets; `spacecraft.ts` satellites, station and ships
- `v2/src/hunt.ts` the space half of chapter 9 (the city half is in `air.ts`); `aliens.ts` the star-ark, minions, shuttle and Watch Tower models; `tower.ts` inside the Watch Tower
- `v2/src/rush.ts` supersonic and re-entry effects and sound
- `v2/src/perceptron.ts` the jet: hull, paint, crest, moving parts, exhaust
- `v2/src/sea.ts` the seabed, coral, kelp, wreck and sea animals
- `v2/src/machines.ts` the Cyclotron motorcycle, Hovertron hovercraft and Diggertron, with their crews
- `v2/src/base.ts` the junkyard: house, garage, sliding doors, runway and underground hangar
- `v2/src/craft.ts` city traffic, enemies and bosses; `cast.ts` characters; `score.ts` music
- `v2/src/main.ts` menus and game flow

There are no image, model or audio files: everything is generated in code.
Add `#debug` to the address of either game for the test hooks on `window.game`.
