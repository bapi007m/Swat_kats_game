import * as THREE from "three";
import { V, disposeScene } from "./engine";
import { World, MOODS } from "./world";
import { Kit, glow } from "./models";
import { Jet } from "./jet";
import { FX } from "./fx";
import type { Ctx, Mode } from "./shared";

/** The jet on a turntable, wearing whatever has been fitted. */
export class Hangar implements Mode {
  scene: THREE.Scene; done: "" | "win" | "lose" = ""; score = 0; kills = 0; time = 0; accuracy = 0; health = 1;
  private world: World; private fx: FX; private jet = new Jet(); private table = new THREE.Group(); private ang = 0.7;
  constructor(private c: Ctx) {
    this.world = new World(c.engine.renderer, MOODS.dusk!, 90); this.scene = this.world.scene; this.fx = new FX(this.scene, 1); c.engine.speed = 0;
    const m = (color: number, metalness: number, roughness: number) => new THREE.MeshStandardMaterial({ color, metalness, roughness }), k = new Kit(), B = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
    const floor = m(0x26343a, 0.5, 0.38), wall = m(0x1c2b31, 0.4, 0.7), rib = m(0x9a5a34, 0.8, 0.4), crate = m(0x0b6f78, 0.4, 0.5), dark = m(0x11181c, 0.7, 0.5), warm = glow(0xffb070, 1.7), line = glow(0xe08a4e, 0.7);
    k.add(floor, B(90, 1, 100), [0, -0.5, 0]).add(wall, B(1, 30, 100), [-38, 15, 0]).add(wall, B(1, 30, 100), [38, 15, 0]);
    for (let i = 0; i < 6; i++) { const z = -44 + i * 17; k.add(rib, new THREE.TorusGeometry(37, 0.8, 8, 40, Math.PI), [0, 3, z], [0, 0, 0], [1, 0.72, 1]); for (const s of [-1, 1]) k.add(warm, B(0.25, 0.35, 9), [s * 37.2, 13, z + 8]).add(line, B(0.3, 0.04, 11), [s * 19, 0.03, z + 8]); }
    for (const [x, y, z, s] of [[-30, 2, -20, 4], [-30, 5.5, -21, 3], [-25, 1.5, -24, 3], [30, 2, -26, 4], [26, 1.5, -20, 3], [31, 1.5, -12, 3]] as const) k.add(crate, B(s, s, s), [x, y, z], [0, x * 0.3, 0]).add(dark, B(s * 1.04, s * 0.14, s * 1.04), [x, y, z], [0, x * 0.3, 0]);
    this.scene.add(k.build());
    const t = new Kit(); t.add(dark, new THREE.CylinderGeometry(13, 13.6, 0.7, 64), [0, 0.35, 0]).add(line, new THREE.TorusGeometry(12.6, 0.08, 8, 90), [0, 0.72, 0], [Math.PI / 2, 0, 0]);
    this.table.add(t.build()); this.jet.obj.position.y = 3; this.table.add(this.jet.obj); this.jet.equip(c.gear); this.scene.add(this.table);
    for (const [x, y, z, col, p] of [[-16, 18, 12, 0xffd9b0, 420], [18, 14, 14, 0x6fdcf0, 520], [0, 20, -14, 0xffe9d4, 260]] as const) { const l = new THREE.PointLight(col, p, 90, 2); l.position.set(x, y, z); this.scene.add(l); }
  }
  /** Swap the fitted parts after a purchase. */
  refit() {
    this.jet.equip(this.c.gear);
    for (const s of [-1, 1]) this.fx.sparks(V(s * 4, 3.6, -1).applyAxisAngle(V(0, 1, 0), this.ang), 26, new THREE.Color(7, 3, 0.7), 14);
  }
  update(dt: number) {
    this.time += dt; this.ang += dt * 0.22; this.table.rotation.y = this.ang; // idle checks: the crew works the controls now and then
    this.jet.animate(dt, { power: 0, pitch: Math.sin(this.time * 0.9) * 0.7, roll: Math.sin(this.time * 0.63) * 0.7, brake: this.time % 9 > 6.5, gear: 1 }); const E = this.c.engine, wide = innerWidth > 1000;
    E.camera.up.set(0, 1, 0); E.camera.position.set(0, 10, 36); E.camera.lookAt(0, 3.4, 0);
    if (wide) E.camera.translateX(-12); // the shop fills the left, so the jet sits on the right
    E.setFov(44); E.camera.updateMatrixWorld(); this.fx.update(dt, innerHeight * E.scale / (2 * Math.tan(E.camera.fov * Math.PI / 360))); this.world.update(dt, E.camera, V());
  }
  draw() {} cheat() {}
  dispose() { disposeScene(this.scene); }
}
