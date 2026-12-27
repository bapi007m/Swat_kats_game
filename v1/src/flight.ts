import * as THREE from "three";
import { V, clamp, damp, lerp, rand, disposeScene } from "./engine";
import { World, City, Land, MOODS, railAt, railR, type Terrain } from "./world";
import { FX, Bolts, Ribbon, segDist, type Bolt } from "./fx";
import { Jet } from "./jet";
import { makeDart, makeMauler, makeFortress, makeEmitter, makeTurret, makeCore, makeWyrmHead, makeWyrmSeg, makeNode, makeStinger, makeLancer, makeHive, makeMine, makeMercy, makeTrain, makeDome, FORT } from "./models";
import { stats, type Stats } from "./gear"; import type { Ctx, Mode } from "./shared";

interface Foe {
  kind: "dart" | "mauler" | "part" | "stinger" | "lancer" | "hive" | "mine"; name: string; obj: THREE.Object3D; pos: THREE.Vector3; vel: THREE.Vector3; dir: THREE.Vector3; hp: number; max: number; r: number; pts: number;
  dead: boolean; shield: boolean; lock: number; t: number; fire: number; breakT: number; brk: THREE.Vector3; trail?: Ribbon; chase?: number; think: (f: Foe, dt: number) => void; onDie?: () => void;
}
interface Ally { name: string; obj: THREE.Object3D; pos: THREE.Vector3; hp: number; max: number; dead: boolean }
interface Missile { p: THREE.Vector3; d: THREE.Vector3; sp: number; turn: number; to: Foe | null; life: number; mine: boolean; tr: Ribbon; dead: boolean }
const CY = new THREE.Color(1.2, 5, 6.5), RED = new THREE.Color(7, 1, 2.2), AMB = new THREE.Color(7, 3, 0.7), UP = V(0, 1, 0);
const S = V(), M4 = new THREE.Matrix4();

export class Flight implements Mode {
  world: World; scene: THREE.Scene; city?: Terrain; allies: Ally[] = []; private beams = new Map<Foe, THREE.Mesh>(); private timer = ""; fx: FX; bolts: Bolts; done: "" | "win" | "lose" = ""; score = 0; kills = 0; time = 0; shots = 0; hits = 0;
  jet = new Jet(); pos = V(0, 260, 760); yaw = 0; pitch = 0; roll = 0; sp = 110; fwd = V(0, 0, -1); private sx = 0; private sy = 0; private camP = V(0, 270, 800); private camUp = V(0, 1, 0);
  k: Stats; hp: number; sh: number; ammo: number; boost = 100; pulse = 0; combo = 0; comboT = 0; private gunT = 0; private inv = 0; private regen = 0; private rollT = 0; private rollDir = 1; private side = 1; private msT = 0; private lockT = 0; private endT = 0; private smokeT = 0;
  private limit = 1350; foes: Foe[] = []; missiles: Missile[] = []; trails: Ribbon[]; objective = ""; bossName = ""; bossHp: () => number = () => 0; private script: Generator<(() => boolean) | number>; private wait: (() => boolean) | number = 0; private hooks: ((dt: number) => void)[] = [];

  constructor(private c: Ctx, private id: "firstlight" | "northern" | "thunderhead" | "ironcrawl" | "coilwyrm" | "attract") {
    this.k = stats(c.gear); this.hp = this.k.hull; this.sh = this.k.shield; this.ammo = this.k.ammo; this.jet.equip(c.gear);
    const mood = MOODS[id === "thunderhead" ? "storm" : id === "coilwyrm" ? "ember" : id === "northern" ? "polar" : id === "ironcrawl" ? "desert" : "dusk"]!;
    this.world = new World(c.engine.renderer, mood, 280); this.scene = this.world.scene; if (id !== "ironcrawl") this.world.addWater();
    if (id === "northern") { this.city = new Land(this.world, "ice"); this.world.addPuffs(26, 2600, 20, 120, 0x5f9fb4, 0.16); }
    else if (id === "ironcrawl") { this.city = new Land(this.world, "canyon"); this.world.addPuffs(14, 2800, 520, 800, 0xfff0dc, 0.4); }
    else if (id !== "thunderhead") { this.city = new City(this.world); this.limit = City.R + 150; this.world.addPuffs(22, 2600, 420, 700, mood.cloudCol, 0.3); }
    else { this.world.addPuffs(60, 2600, 330, 640, 0x6d828a, 0.42); this.world.addPuffs(16, 2200, 60, 220, 0x7d9298, 0.2); this.world.addRain(3500, 120); this.world.addLightning(() => c.audio.play("thunder", 0.7), 6); }
    this.fx = new FX(this.scene, 1); this.bolts = new Bolts(this.scene); this.scene.add(this.jet.obj);
    this.trails = [-1, 1].map(() => new Ribbon(this.scene, 34, 0.13, new THREE.Color(0.45, 1.0, 1.15)));
    this.script = id === "firstlight" ? this.raid() : id === "thunderhead" ? this.fortress() : id === "coilwyrm" ? this.wyrm() : id === "northern" ? this.convoy() : id === "ironcrawl" ? this.train() : this.idle();
    c.engine.speed = 0;
  }
  get accuracy() { return this.shots ? Math.min(1, this.hits / this.shots) : 0; }
  /** Enemy damage and rate of fire. The last two jet missions hit harder, since pilots arrive there with upgrades. */
  private get threat() { return this.c.diff * (this.id === "ironcrawl" ? 1.3 : this.id === "coilwyrm" ? 1.35 : 1); }
  get health() { return Math.max(0, this.hp) / this.k.hull; }
  private *idle(): Generator<number> { while (true) yield 10; }

  // ---------------------------------------------------------------- missions
  private *raid(): Generator<(() => boolean) | number> {
    const { hud } = this.c, clear = () => this.alive().length === 0;
    this.objective = "Get airborne"; hud.radio("brannock", "Steer with the mouse or WASD. Hold SPACE or left click for the cannons."); yield 3;
    this.objective = "Wave 1 of 3: destroy the darts"; this.spawn("dart", 4); yield clear;
    hud.radio("pim", "Hold them in view and the missiles lock by themselves. Right click or F to fire."); yield 2;
    this.objective = "Wave 2 of 3: destroy the darts"; this.spawn("dart", 6); yield clear;
    hud.radio("umbra", "Enough. Maulers, flatten something expensive."); yield 2;
    this.objective = "Wave 3 of 3: stop the Maulers"; this.spawn("mauler", 3); this.spawn("dart", 4); hud.radio("brannock", "Those big ones fire homing rockets. Q or E to barrel roll out of the way!"); yield clear;
    hud.radio("pim", "Skies clear over Port Meridian. Paint's fine. Mostly."); yield 3; this.done = "win";
  }
  private *fortress(): Generator<(() => boolean) | number> {
    const { hud } = this.c, clear = () => this.alive().length === 0;
    this.objective = "Clear the escort"; this.spawn("dart", 5); hud.radio("pim", "Visibility's soup. Trust the brackets."); yield clear;
    const ship = makeFortress(), at = V(0, 300, -1500); let ang = 0, dying = 0; this.scene.add(ship); hud.radio("umbra", "You are late to your own funeral."); hud.banner("THE GALLOWMERE"); this.c.audio.music("boss");
    const place = (f: Foe, l: THREE.Vector3) => { f.pos.copy(l).applyQuaternion(ship.quaternion).add(ship.position); f.obj.position.copy(f.pos); };
    const parts: { f: Foe; l: THREE.Vector3 }[] = [];
    const part = (name: string, o: THREE.Object3D, l: THREE.Vector3, hp: number, r: number, pts: number, think: Foe["think"], shield = false) => { const f = this.addFoe("part", name, o, V(), hp, r, pts, think); f.shield = shield; parts.push({ f, l }); return f; };
    const ems = [[1, -70], [-1, -70], [1, 60], [-1, 60]].map(([s, z]) => part("EMITTER", makeEmitter(), V(s! * (FORT.x + 23), 0, z!), 190, 10, 600, (f, dt) => { f.obj.rotation.y += dt * 2; }));
    const gun = (f: Foe, dt: number) => {
      const to = S.subVectors(this.pos, f.pos).clone(), d = to.length(); f.obj.quaternion.setFromRotationMatrix(M4.lookAt(V(), to, UP)); f.fire -= dt;
      if (f.fire < 0 && d < 620) { f.fire = f.breakT-- > 0 ? 0.16 : (f.breakT = 4, rand(2.2, 4)); const lead = to.addScaledVector(this.fwd, this.sp * d / 290).normalize(); this.shoot(f.pos.clone().addScaledVector(lead, 10), lead, 290, 5, 0.012); }
    };
    for (const [x, y, z] of [[16, 27, -75], [-16, 27, -75], [14, 28, 40], [-14, 28, 40], [15, -27, 85], [-15, -27, 85]]) part("FLAK GUN", makeTurret(), V(x, y, z), 60, 7, 250, gun);
    const core = part("CORE", makeCore(), V(0, -FORT.y - 17, 0), 620, 13, 4000, (f, dt) => { f.obj.rotation.y += dt; f.fire -= dt; if (!f.shield && f.fire < 0) { f.fire = 2.8; this.launch(f.pos, null, false); } }, true);
    const bub = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: this.world.uTime, k: { value: 1 } }, vertexShader: `varying vec3 n,v,p; void main(){ p=position; vec4 m=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }`, fragmentShader: `varying vec3 n,v,p; uniform float t,k; void main(){ float f=pow(1.-abs(dot(normalize(n),v)),3.); float s=smoothstep(.9,1.,sin(p.y*40.+t*3.)); gl_FragColor=vec4(vec3(1.4,.2,.6)*(f+s*.12)*k,1.); }` }));
    bub.scale.set(FORT.x * 1.35, FORT.y * 1.9, FORT.z * 1.12); ship.add(bub);
    this.bossName = "GALLOWMERE"; this.bossHp = () => (ems.reduce((a, f) => a + Math.max(0, f.hp), 0) + Math.max(0, core.hp)) / (190 * 4 + 620);
    this.hooks.push(dt => {
      if (dying > 0) { dying += dt; at.y -= dt * dying * 9; ship.rotation.x += dt * 0.03; ship.rotation.z += dt * 0.05; ship.position.copy(at); if (Math.random() < dt * 9) { const p = V(rand(-40, 40), rand(-25, 25), rand(-140, 140)).applyQuaternion(ship.quaternion).add(at); this.fx.explode(p, rand(1.5, 3.4)); this.c.audio.play("boom", 0.8); this.c.engine.shake = Math.max(this.c.engine.shake, 0.6); } return; }
      ang += dt * 0.032; const w = V(Math.sin(ang) * 620, 280 + Math.sin(ang * 3) * 25, -Math.cos(ang) * 620); at.lerp(w, 1 - Math.exp(-dt * 0.35)); ship.position.copy(at); ship.rotation.y = -ang - Math.PI / 2; ship.updateMatrixWorld();
      for (const p of parts) if (!p.f.dead) place(p.f, p.l);
      const L = this.pos.clone().sub(at).applyQuaternion(ship.quaternion.clone().invert()), e = Math.hypot(L.x / (FORT.x + 3), L.y / (FORT.y + 3), L.z / (FORT.z + 3));
      if (e < 1) { L.multiplyScalar(1.04 / Math.max(e, 0.05)); this.pos.copy(L.applyQuaternion(ship.quaternion).add(at)); this.hurt(18, true); }
      for (const b of this.bolts.list) if (b.mine) { const q = b.p.clone().sub(at).applyQuaternion(ship.quaternion.clone().invert()); if (Math.hypot(q.x / FORT.x, q.y / FORT.y, q.z / FORT.z) < 0.97) { b.life = 0; this.fx.sparks(b.p, 3, AMB, 20); } }
    });
    let esc = 0; this.objective = "Destroy the 4 shield emitters";
    yield () => { const n = ems.filter(f => !f.dead).length; this.objective = `Destroy the shield emitters: ${n} left`; if (this.time > esc) { esc = this.time + 24; if (this.alive().filter(f => f.kind === "dart").length < 3) this.spawn("dart", 2); } return n === 0; };
    core.shield = false; bub.visible = false; this.fx.ring(ship.position, 260, RED, 1.4); this.c.audio.play("pulse"); this.c.engine.flash = 0.35; this.objective = "Shield down! Hit the core under the hull"; hud.radio("pim", "Shield's gone! Core is hanging right off the belly. Get under it!");
    yield () => core.dead; dying = 0.01; for (const p of parts) if (!p.f.dead) this.kill(p.f); for (const f of this.alive()) this.kill(f);
    this.bossName = ""; this.objective = "Gallowmere is going down"; this.c.audio.play("bigboom"); hud.radio("brannock", "Look at that. Biggest thing I never had to fix."); yield 6; this.done = "win";
  }
  private *wyrm(): Generator<(() => boolean) | number> {
    const { hud } = this.c; hud.radio("pim", "City's lit up red. Something's moving between the towers."); this.objective = "Find the source of the signal"; yield 3.5;
    hud.banner("COILWYRM"); hud.radio("umbra", "Swallow them."); this.c.audio.music("boss"); this.c.engine.shake = 1;
    const N = 20, GAP = 19, head = V(0, 420, -900), dir = V(0, -0.2, 1).normalize(), path: THREE.Vector3[] = []; for (let i = 0; i < N * GAP / 2 + 20; i++) path.push(head.clone().addScaledVector(dir, -i * 2));
    const hObj = makeWyrmHead(), segs = Array.from({ length: N }, (_, i) => { const node = i % 4 === 2, o = makeWyrmSeg(1.05 - i / N * 0.65, node); this.scene.add(o); return { o, node, f: null as Foe | null, s: 1.05 - i / N * 0.65 }; });
    let rage = 0, atk = 3, mode = 0, goal = V(), gT = 0, dying = 0;
    const H = this.addFoe("part", "COILWYRM", hObj, head, 720, 15, 6000, () => {}); H.shield = true;
    const nodes = segs.filter(s => s.node).map(s => s.f = this.addFoe("part", "POWER NODE", makeNode(), V(), 210, 9, 800, f => { f.obj.rotation.y += 0.05; }));
    this.bossName = "COILWYRM"; this.bossHp = () => (nodes.reduce((a, f) => a + Math.max(0, f.hp), 0) + Math.max(0, H.hp)) / (nodes.length * 210 + 720);
    this.hooks.push(dt => {
      gT -= dt; if (gT < 0) { mode = (mode + 1) % 3; gT = mode === 2 ? 5 : 6; const a = rand(6.28); goal.set(Math.cos(a) * 480, rand(200, 420), Math.sin(a) * 480); }
      const want = (mode === 2 && !dying ? this.pos.clone().addScaledVector(this.fwd, 120) : goal.clone().add(V(Math.sin(this.time) * 160, 0, Math.cos(this.time) * 160))).sub(head); if (head.y < 130) want.y = Math.abs(want.y) + 200; want.normalize();
      if (dying) { dying += dt; want.set(dir.x, -0.6, dir.z).normalize(); }
      dir.lerp(want, 1 - Math.exp(-dt * (1.0 + rage * 0.5))).normalize(); const sp = (92 + rage * 26) * dt; head.addScaledVector(dir, sp); if (head.y < 60 && !dying) head.y = 60;
      while (path[0]!.distanceTo(head) > 2) path.unshift(path[0]!.clone().add(head.clone().sub(path[0]!).setLength(2))); path.length = Math.min(path.length, N * GAP / 2 + 30);
      H.pos.copy(head); H.vel.copy(dir).multiplyScalar(sp / dt); hObj.position.copy(head); hObj.quaternion.setFromRotationMatrix(M4.lookAt(V(), dir, UP));
      segs.forEach((s, i) => {
        const k = Math.min(path.length - 2, Math.floor((i * GAP + 24) / 2)), p = path[k]!, q = path[Math.max(0, k - 3)]!; s.o.position.copy(p); s.o.quaternion.setFromRotationMatrix(M4.lookAt(p, q, UP)); s.o.rotateZ(Math.sin(this.time * 1.5 - i * 0.4) * 0.35);
        if (s.f && !s.f.dead) { s.f.pos.copy(V(0, 13 * s.s, 0).applyQuaternion(s.o.quaternion).add(p)); s.f.obj.position.copy(s.f.pos); }
        if (!dying && p.distanceTo(this.pos) < 11 * s.s + 4) { const n = this.pos.clone().sub(p).normalize(); this.pos.copy(p).addScaledVector(n, 11 * s.s + 6); this.hurt(16, true); }
        for (const b of this.bolts.list) if (b.mine && segDist(b.o, b.p, p) < 8.5 * s.s) { b.life = 0; this.fx.sparks(b.p, 3, AMB, 18); }
        if (dying > i * 0.17 + 0.5 && s.o.visible) { s.o.visible = false; this.fx.explode(p, 2.2); this.c.audio.play("boom"); this.c.engine.shake = 0.7; }
      });
      if (dying) return;
      if (head.distanceTo(this.pos) < 20) { this.pos.addScaledVector(this.pos.clone().sub(head).normalize(), 12); this.hurt(28, true); }
      atk -= dt; const to = this.pos.clone().sub(head), d = to.length(); to.normalize();
      if (atk < 0 && d < 750) {
        atk = 3.4 - rage; const mouth = head.clone().addScaledVector(dir, 26); this.fx.light(mouth, 12000, 0xff4070);
        if (mode === 0) { const rt = V().crossVectors(to, UP).normalize(), up = V().crossVectors(rt, to); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; this.shoot(mouth, to.clone().addScaledVector(rt, Math.cos(a) * 0.14).addScaledVector(up, Math.sin(a) * 0.14).normalize(), 190, 9, 0, 3.4); } this.shoot(mouth, to, 190, 9, 0, 3.4); }
        else if (mode === 1) { this.launch(mouth, null, false); this.launch(mouth, null, false); }
        else { for (let i = 0; i < 7; i++) this.shoot(mouth, to.clone().addScaledVector(this.fwd, 0.35).normalize(), 270 - i * 14, 6, 0.05, 2.4); }
      }
    });
    yield () => { const n = nodes.filter(f => !f.dead).length; this.objective = `Shatter the amber power nodes: ${n} left`; rage = (nodes.length - n) / nodes.length * 0.8; return n === 0; };
    H.shield = false; rage = 1.1; this.objective = "Finish it: aim for the head"; this.c.engine.flash = 0.3; this.c.audio.play("pulse"); hud.radio("brannock", "Its armour's cold. Put everything you've got into that ugly face!");
    this.spawn("dart", 3); yield () => H.dead; dying = 0.01; for (const f of this.alive()) this.kill(f); this.bossName = ""; this.objective = "Port Meridian is safe"; this.c.audio.play("bigboom"); hud.radio("umbra", "No, no! My beautiful coil!"); yield 4; hud.radio("pim", "Talon and Wrecker to the city: sleep tight. We're on watch."); yield 3.5; this.done = "win";
  }

  private *convoy(): Generator<(() => boolean) | number> {
    const { hud } = this.c, clear = () => this.alive().length === 0, wave = (n: number, t: string) => { this.objective = `Wave ${n} of 4: ${t}`; };
    [["PETREL", -46, 330], ["FULMAR", 52, 190], ["KITTIWAKE", -30, 40]].forEach(([n, x, z]) => { const obj = makeMercy(), pos = V(x as number, 215, z as number); this.scene.add(obj); this.allies.push({ name: n as string, obj, pos, hp: 260, max: 260, dead: false }); });
    this.hooks.push(dt => { for (const a of this.allies) {
      if (a.dead) { if (a.pos.y > -40) { a.pos.y -= dt * 24; a.obj.rotation.x -= dt * 0.12; if (Math.random() < dt * 7) this.fx.explode(a.pos.clone().add(V(rand(-10, 10), rand(-8, 8), rand(-34, 34))), 1.3); } else a.obj.visible = false; }
      else { a.pos.z -= dt * 6; a.pos.y = 215 + Math.sin(this.time * 0.6 + a.pos.x) * 4; a.obj.rotation.z = Math.sin(this.time * 0.5 + a.pos.x) * 0.03; if (a.hp < a.max * 0.5 && Math.random() < 0.25) this.fx.smoke.emit(a.pos, rand(-3, 3), 7, 8, 1.6, 6, 18, 0.08, 0.09, 0.1, 0.5);
        const L = this.pos.clone().sub(a.pos), e = Math.hypot(L.x / 17, L.y / 17, L.z / 48); if (e < 1) { this.pos.copy(a.pos).add(L.multiplyScalar(1.03 / Math.max(e, 0.05))); this.hurt(10, true); } }
      a.obj.position.copy(a.pos);
    } });
    this.objective = "Join the convoy"; hud.radio("pim", "There they are: three mercy ships, full of medicine and no guns at all."); yield 3.5;
    wave(1, "stop the Stingers"); hud.radio("brannock", "Stingers! Flying bombs. They want the ships, not you, so get in front of them."); this.spawn("stinger", 5); yield clear;
    yield 1.5; wave(2, "silence the Lancers"); hud.radio("pim", "Lancers up high. When that thin red line locks on, move, or roll!"); this.spawn("lancer", 2); this.spawn("dart", 3); yield clear;
    yield 1.5; wave(3, "protect the airships"); hud.radio("umbra", "Medicine is only useful to the living. Sting them again."); this.spawn("stinger", 7); this.spawn("lancer", 2); yield clear;
    yield 1.5; wave(4, "destroy the Hives"); hud.banner("HIVE CARRIERS"); this.c.audio.music("boss"); hud.radio("brannock", "That's where they're coming from! Crack the Hives and the swarm stops."); const hives = this.spawn("hive", 2); this.spawn("dart", 2);
    this.bossName = "HIVE CARRIERS"; this.bossHp = () => hives.reduce((a, f) => a + Math.max(0, f.hp) / f.max, 0) / 2; yield () => hives.every(f => f.dead);
    this.bossName = ""; this.objective = "Mop up the last of them"; yield clear; const left = this.allies.filter(a => !a.dead).length; this.score += left * 800; hud.pop(`+${left * 800}  SHIPS SAVED`, ""); this.objective = `${left} of 3 airships safe`;
    hud.radio("pim", left === 3 ? "All three through, and what a sky to fly home under." : "Convoy's through. We'll raise a mug for the ones we lost."); yield 4.5; this.done = "win";
  }
  private *train(): Generator<(() => boolean) | number> {
    const { hud } = this.c, GOAL = 5.9, SPEED = 21; let a0 = 0.15, dying = 0, fanT = 3;
    for (const o of [-4.6, 4.6]) { const r = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 220 }, (_, i) => railAt(i / 220 * Math.PI * 2, o)), true), 900, 0.5, 6, true), new THREE.MeshStandardMaterial({ color: 0x8a8078, metalness: 0.9, roughness: 0.35 })); r.position.y = 0.5; r.receiveShadow = true; this.scene.add(r); }
    for (let i = 0; i < 9; i++) { const d = makeDome(); d.position.copy(railAt(GOAL + 0.1 + (i % 5) * 0.045, i < 5 ? 38 : -38)); d.scale.setScalar(rand(0.7, 1.15)); d.rotation.y = rand(6); this.scene.add(d); }
    for (let i = 0; i < 16; i++) { const p = railAt(0.7 + i * 0.32, rand(-40, 40)); p.y = rand(45, 95); const m = this.addFoe("mine", "SNARE MINE", makeMine(), p, 8, 5, 60, (f, dt) => { f.obj.rotation.y += dt; f.obj.position.y = f.pos.y = p.y + Math.sin(this.time + p.x) * 3; if (f.pos.distanceTo(this.pos) < 24 && this.hp > 0) { this.burst(f); this.hurt(16); } }); m.t = 0; }
    interface Car { f: Foe; off: number; y: number } const cars: Car[] = [], add = (kind: "engine" | "gun" | "rocket", i: number, hp: number, think: Foe["think"]) => { const f = this.addFoe("part", kind === "engine" ? "IRONCRAWL" : kind === "gun" ? "GUN CAR" : "ROCKET CAR", makeTrain(kind), V(), hp, kind === "engine" ? 17 : 13, kind === "engine" ? 5000 : 500, think); cars.push({ f, off: i ? 10 + i * 36 : 0, y: kind === "engine" ? 13 : 11 }); return f; };
    const near = (f: Foe) => f.pos.distanceTo(this.pos), top = (f: Foe) => f.pos.clone().add(V(0, 10, 0));
    const gun = (f: Foe, dt: number) => { f.fire -= dt; if (f.fire < 0 && near(f) < 560) { f.fire = f.breakT-- > 0 ? 0.15 : (f.breakT = 5, rand(1.8, 3.2) / this.threat); const p = top(f), d = this.pos.clone().sub(p); this.shoot(p, d.addScaledVector(this.fwd, this.sp * d.length() / 300).normalize(), 300, 5, 0.015); } };
    const rocket = (f: Foe, dt: number) => { f.fire -= dt; if (f.fire < 0 && near(f) < 650) { f.fire = rand(5, 8) / this.threat; this.launch(top(f), null, false, V(rand(-0.3, 0.3), 1, rand(-0.3, 0.3)).normalize()); } };
    const eng = add("engine", 0, 760, (f, dt) => { if (Math.random() < 0.5) this.fx.smoke.emit(f.pos.clone().add(V(0, 15, 0)), rand(-3, 3), 16, rand(-3, 3), 2, 5, 20, 0.07, 0.06, 0.06, 0.5); fanT -= dt; if (f.shield || fanT > 0 || near(f) > 620) return; fanT = 2.2 / this.threat; const p = top(f), d = this.pos.clone().sub(p).normalize(), r = V().crossVectors(d, UP).normalize(); for (let i = -4; i <= 4; i++) this.shoot(p, d.clone().addScaledVector(r, i * 0.07).normalize(), 210, 8, 0, 2.8); if (Math.random() < 0.5) this.launch(p, null, false, V(0, 1, 0)); });
    eng.shield = true; const wagons = (["gun", "rocket", "gun", "rocket", "gun", "gun"] as const).map((k, i) => add(k, i + 1, 170, k === "gun" ? gun : rocket));
    this.bossName = "IRONCRAWL"; this.bossHp = () => (wagons.reduce((s, f) => s + Math.max(0, f.hp), 0) + Math.max(0, eng.hp)) / (170 * 6 + 760);
    const place = (c: Car) => { const a = a0 - c.off / railR(a0 - c.off / 660), p = railAt(a), q = railAt(a + 0.01).sub(p).normalize(); c.f.obj.position.copy(p).setY(0.6); c.f.obj.quaternion.setFromRotationMatrix(M4.lookAt(V(), q, UP)); c.f.pos.copy(p).setY(c.y); c.f.vel.copy(q).multiplyScalar(dying ? 0 : SPEED); };
    this.hooks.push(dt => {
      if (dying) return; const p = railAt(a0), q = railAt(a0 + 0.002); a0 += SPEED * dt / (q.distanceTo(p) / 0.002); for (const c of cars) if (!c.f.dead) { place(c); if (Math.random() < 0.3) this.fx.sparks(c.f.pos.clone().setY(1.2), 1, AMB, 12, 0.7); }
      const secs = Math.max(0, Math.round((GOAL - a0) * 690 / SPEED)); this.timer = `Reaches Saltglass in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`; if (a0 >= GOAL && !this.endT && this.hp > 0) this.fail("brannock", "It's in the town! We were too slow, kid.");
    });
    for (const c of cars) place(c); this.objective = "Find the train in the canyon"; hud.radio("pim", "There's a town at the end of this line, and that thing isn't stopping."); yield 3.5;
    hud.banner("THE IRONCRAWL"); this.c.audio.music("boss"); hud.radio("brannock", "Engine's plated solid while the cars feed it. Pick them off, back to front or any way you like."); let esc = this.time + 16;
    yield () => { const n = wagons.filter(f => !f.dead).length; this.objective = `Destroy the cars: ${n} left`; if (this.time > esc) { esc = this.time + 26; if (this.alive().filter(f => f.kind === "dart" || f.kind === "lancer").length < 3) this.spawn(Math.random() < 0.5 ? "dart" : "lancer", 2); } return n === 0; };
    eng.shield = false; this.c.engine.flash = 0.3; this.c.audio.play("pulse"); this.objective = "Armour's open! Destroy the engine"; hud.radio("pim", "Its plates are venting! Now, while it's hot!"); yield () => eng.dead;
    dying = 1; this.timer = ""; this.bossName = ""; for (const f of this.alive()) f.kind === "mine" ? this.burst(f) : this.kill(f); this.c.audio.play("bigboom"); this.c.engine.shake = 1; for (let i = 0; i < 7; i++) { this.fx.explode(eng.pos.clone().add(V(rand(-25, 25), rand(0, 20), rand(-25, 25))), rand(2, 3.6)); yield 0.3; }
    this.objective = "Saltglass is safe"; hud.radio("umbra", "That was a limited edition."); yield 3; hud.radio("brannock", "Lovely boiler work, mind you. Shame about the owner."); yield 3; this.done = "win";
  }
  private fail(who: "pim" | "brannock", t: string) { if (this.endT > 0) return; this.endT = 3.5; this.objective = "Mission failed"; this.c.hud.radio(who, t); this.c.audio.play("bigboom"); this.c.engine.shake = 0.8; }

  // ---------------------------------------------------------------- foes
  alive() { return this.foes.filter(f => !f.dead); }
  private addFoe(kind: Foe["kind"], name: string, obj: THREE.Object3D, pos: THREE.Vector3, hp: number, r: number, pts: number, think: Foe["think"]) {
    const f: Foe = { kind, name, obj, pos: pos.clone(), vel: V(), dir: V(0, 0, 1), hp, max: hp, r, pts, dead: false, shield: false, lock: 0, t: rand(10), fire: rand(1.5, 4), breakT: 0, brk: V(), think }; obj.position.copy(f.pos); this.scene.add(obj); this.foes.push(f); return f;
  }
  private spawn(kind: "dart" | "mauler" | "stinger" | "lancer" | "hive", n: number) {
    const made: Foe[] = [];
    const a0 = this.yaw + Math.PI + rand(-0.4, 0.4);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i - n / 2) * 0.16, p = V(this.pos.x + Math.sin(a) * 780, clamp(this.pos.y + rand(-20, 90), 190, 420), this.pos.z + Math.cos(a) * 780), big = kind === "mauler";
      const l = Math.hypot(p.x, p.z); if (l > this.limit) { p.x *= this.limit / l; p.z *= this.limit / l; }
      const [mk, hp, r, pts, think] = { dart: [makeDart, 34, 7.5, 200, this.fly], mauler: [makeMauler, 130, 11, 600, this.fly], stinger: [makeStinger, 20, 6.5, 150, this.sting], lancer: [makeLancer, 75, 9, 450, this.lance], hive: [makeHive, 520, 17, 1500, this.brood] }[kind] as [() => THREE.Object3D, number, number, number, Foe["think"]];
      const f = this.addFoe(kind, kind.toUpperCase(), mk(), p, hp, r, pts, think); made.push(f); f.dir.subVectors(this.pos, p).normalize(); if (kind === "lancer" || kind === "hive") continue; f.trail = new Ribbon(this.scene, 20, big ? 1 : 0.5, new THREE.Color(1.6, 0.35, 0.6));
    }
    return made;
  }
  private climb(p: THREE.Vector3, d: THREE.Vector3) { return Math.max(this.city?.height(p.x, p.z, 14) ?? 0, this.city?.height(p.x + d.x * 60, p.z + d.z * 60, 14) ?? 0) + 30; }
  /** Stinger: weaves towards the nearest airship (or the jet) and detonates. */
  private sting = (f: Foe, dt: number) => {
    let goal = this.pos, best = 1e9, ship: Ally | null = null; for (const a of this.allies) if (!a.dead) { const d = a.pos.distanceTo(f.pos); if (d < best) { best = d; goal = a.pos; ship = a; } }
    const want = goal.clone().sub(f.pos), d = want.length(); want.normalize(); const side = V().crossVectors(want, UP), k = clamp(d / 260, 0, 0.55); want.addScaledVector(side, Math.sin(this.time * 2.4 + f.t * 9) * k).add(V(0, Math.cos(this.time * 2 + f.t * 7) * k * 0.6, 0)); if (f.pos.y < this.climb(f.pos, f.dir)) want.y += 1.5;
    f.dir.lerp(want.normalize(), 1 - Math.exp(-dt * 2.4)).normalize(); f.vel.copy(f.dir).multiplyScalar(56); f.pos.addScaledVector(f.vel, dt); f.obj.position.copy(f.pos); f.obj.quaternion.setFromRotationMatrix(M4.lookAt(V(), f.dir, UP)); f.obj.rotateZ(this.time * 5); f.trail?.push(f.pos);
    if (ship && Math.hypot((f.pos.x - goal.x) / 17, (f.pos.y - goal.y) / 17, (f.pos.z - goal.z) / 47) < 1.1) { this.burst(f); this.hitAlly(ship, 40 * this.threat); } else if (f.pos.distanceTo(this.pos) < 9 && this.hp > 0) { this.burst(f); this.hurt(18); }
  };
  /** Lancer: hovers at range, draws a thin warning line, then fires a beam along it. */
  private lance = (f: Foe, dt: number) => {
    f.t += dt; const to = this.pos.clone().sub(f.pos), d = to.length(); to.normalize(); const drift = V(Math.cos(f.t * 0.4), Math.sin(f.t * 0.7) * 0.4, Math.sin(f.t * 0.4)); if (d > 520) drift.addScaledVector(to, 2.2); else if (d < 200) drift.addScaledVector(to, -1.6); const g = this.climb(f.pos, drift) + 20; if (f.pos.y < g) drift.y += 2;
    f.vel.copy(drift).multiplyScalar(20); f.pos.addScaledVector(f.vel, dt); f.obj.position.copy(f.pos); f.fire -= dt; let beam = this.beams.get(f);
    if (!beam) { beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 0.8, 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); beam.visible = false; this.scene.add(beam); this.beams.set(f, beam); }
    const mat = beam.material as THREE.MeshBasicMaterial, aim = (k: number) => f.dir.lerp(this.pos.clone().addScaledVector(this.fwd, this.sp * 0.3).sub(f.pos).normalize(), 1 - Math.exp(-dt * k)).normalize();
    if (f.breakT > 0) { // charging: track, then hold still for the last 0.4 s so it can be dodged
      f.breakT -= dt; if (f.breakT > 0.4) aim(6); beam.visible = true; mat.opacity = f.breakT > 0.4 ? 0.16 : 0.3 + 0.3 * Math.sin(this.time * 70); beam.scale.set(0.22, 0.22, 1100);
      if (f.breakT <= 0) { f.brk.x = 0.32; mat.opacity = 1; beam.scale.set(1.7, 1.7, 1100); this.c.audio.play("scatter", 0.8); this.fx.light(f.pos, 14000, 0xff3060); const a = f.pos.clone(), b = a.clone().addScaledVector(f.dir, 1100); if (segDist(a, b, this.pos) < 9 && this.hp > 0) this.hurt(24); }
    } else if (f.brk.x > 0) { f.brk.x -= dt; const s = Math.max(0.01, f.brk.x / 0.32); beam.scale.set(1.7 * s, 1.7 * s, 1100); if (f.brk.x <= 0) beam.visible = false; }
    else { aim(2.5); if (f.fire < 0 && d < 640) { f.fire = rand(4, 6.5) / this.threat; f.breakT = 1.5; this.c.audio.play("lock", 0.7); } }
    f.obj.quaternion.setFromRotationMatrix(M4.lookAt(V(), f.dir, UP)); beam.position.copy(f.pos).addScaledVector(f.dir, 11); beam.lookAt(beam.position.clone().add(f.dir));
  };
  /** Hive: circles the convoy and keeps launching Stingers. */
  private brood = (f: Foe, dt: number) => {
    const lead = this.allies.find(a => !a.dead)?.pos ?? this.pos; f.t += dt; const a = f.t * 0.13 + f.pts, want = V(lead.x + Math.cos(a) * 330, 300 + Math.sin(f.t * 0.5) * 20, lead.z + Math.sin(a) * 330).sub(f.pos), d = want.length(); want.normalize();
    f.dir.lerp(want, 1 - Math.exp(-dt * 0.8)).normalize(); f.vel.copy(f.dir).multiplyScalar(Math.min(48, d)); if (f.pos.y < this.climb(f.pos, f.dir)) f.vel.y += 30; f.pos.addScaledVector(f.vel, dt); f.obj.position.copy(f.pos); f.obj.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(M4.lookAt(V(), V(f.dir.x, f.dir.y * 0.3, f.dir.z), UP)), 1 - Math.exp(-dt * 2)); f.fire -= dt;
    if (f.fire < 0 && this.alive().filter(x => x.kind === "stinger").length < 6) { f.fire = rand(5, 7.5) / this.threat; for (const s of [-1, 1]) { const p = V(s * 14, 0, 0).applyQuaternion(f.obj.quaternion).add(f.pos), k = this.addFoe("stinger", "STINGER", makeStinger(), p, 20, 6.5, 150, this.sting); k.dir.copy(f.dir); k.trail = new Ribbon(this.scene, 20, 0.5, new THREE.Color(1.6, 0.35, 0.6)); } this.c.audio.play("missile", 0.4); }
  };
  private hitAlly(a: Ally, n: number) { if (a.dead || this.c.god) return; a.hp -= n; this.c.audio.play("boom", 0.7); if (a.hp > 0) return; a.dead = true; a.hp = 0; this.fx.explode(a.pos, 4); this.c.audio.play("bigboom", 0.9); this.c.hud.radio("pim", `We've lost the ${a.name[0]}${a.name.slice(1).toLowerCase()}!`); if (this.allies.every(x => x.dead)) this.fail("brannock", "That's all three down. Turn for home, kid."); }
  /** Detonate without awarding the player anything. */
  private burst(f: Foe) { if (f.dead) return; f.dead = true; this.scrap(f); this.fx.explode(f.pos, 1); this.c.audio.play("boom", 0.9 - f.pos.distanceTo(this.pos) / 900); }
  private scrap(f: Foe) { this.scene.remove(f.obj); f.trail?.remove(); const b = this.beams.get(f); if (b) { this.scene.remove(b); b.geometry.dispose(); (b.material as THREE.Material).dispose(); this.beams.delete(f); } }
  private fly = (f: Foe, dt: number) => {
    const big = f.kind === "mauler", to = this.pos.clone().sub(f.pos), d = to.length(); to.divideScalar(d); let want: THREE.Vector3;
    if (f.breakT > 0) { f.breakT -= dt; want = f.brk.clone(); } else { want = to.clone().addScaledVector(this.fwd, clamp(d / 900, 0, 0.5)); f.chase = (f.chase ?? 0) + dt; if (d < (big ? 190 : 110) || f.chase > 10) { f.chase = 0; /* long chases can settle into an endless circle */ f.breakT = rand(2, 3.6); f.brk.set(rand(-1, 1), rand(-0.15, 0.55), rand(-1, 1)).normalize(); } }
    const g = Math.max(this.city?.height(f.pos.x + f.dir.x * 95, f.pos.z + f.dir.z * 95, 14) ?? 0, this.city?.height(f.pos.x, f.pos.z, 12) ?? 0) + 34; if (f.pos.y < g) want.y += 1.6 + (g - f.pos.y) * 0.03; if (f.pos.y > 520) want.y -= 0.8; if (Math.hypot(f.pos.x, f.pos.z) > this.limit) want.add(V(-f.pos.x, 0, -f.pos.z).normalize().multiplyScalar(2));
    for (const o of this.foes) if (o !== f && !o.dead && o.kind !== "part") { S.subVectors(f.pos, o.pos); const q = S.length(); if (q < 38 && q > 0) want.addScaledVector(S, 0.8 / q); }
    want.normalize(); const old = f.dir.clone(); f.dir.lerp(want, 1 - Math.exp(-dt * (big ? 0.85 : 1.6))).normalize(); f.vel.copy(f.dir).multiplyScalar(big ? 66 : 92); f.pos.addScaledVector(f.vel, dt);
    const lat = V().crossVectors(old, f.dir).y / Math.max(dt, 0.001), up = V(0, 1, 0).addScaledVector(V().crossVectors(f.dir, UP), -clamp(lat, -1.2, 1.2)); f.obj.position.copy(f.pos); f.obj.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(M4.lookAt(V(), f.dir, up)), 1 - Math.exp(-dt * 8));
    f.trail?.push(f.pos.clone().addScaledVector(f.dir, -5)); f.fire -= dt;
    if (f.fire < 0 && d < (big ? 700 : 480) && f.dir.dot(to) > (big ? 0.8 : 0.95)) {
      if (big) { f.fire = rand(4.5, 7) / this.threat; this.launch(f.pos, null, false); }
      else { if (f.t++ % 5 < 4) f.fire = 0.13; else f.fire = rand(1.4, 3) / this.threat; this.shoot(f.pos.clone().addScaledVector(f.dir, 6), to.clone().addScaledVector(this.fwd, this.sp / 330 * 0.9).normalize(), 330, 4, 0.02); }
    }
  };
  private shoot(p: THREE.Vector3, d: THREE.Vector3, sp: number, dmg: number, spread: number, w = 1.1) { this.bolts.fire(p, d.clone().add(V(rand(-spread, spread), rand(-spread, spread), rand(-spread, spread))).normalize().multiplyScalar(sp), dmg, false, RED, w, w > 2 ? w : 7, 4); this.c.audio.play("enemy", 1 - p.distanceTo(this.pos) / 700); }
  private launch(p: THREE.Vector3, to: Foe | null, mine: boolean, d?: THREE.Vector3) {
    const dir = d ?? this.pos.clone().sub(p).normalize().add(V(rand(-0.4, 0.4), rand(0, 0.6), rand(-0.4, 0.4))).normalize(); this.missiles.push({ p: p.clone(), d: dir, sp: mine ? 170 : 110, turn: mine ? 4.2 : 1.35, to, life: mine ? 5 : 7.5, mine, dead: false, tr: new Ribbon(this.scene, 30, mine ? 0.8 : 1.1, mine ? new THREE.Color(1, 3, 3.6) : new THREE.Color(4, 1, 0.5)) }); this.c.audio.play("missile", mine ? 0.8 : 0.5);
  }
  private damage(f: Foe, n: number, at: THREE.Vector3) {
    if (f.dead) return; if (f.shield) { this.fx.sparks(at, 5, new THREE.Color(3, 0.5, 1.6), 25); return; }
    f.hp -= n; this.c.hud.hitT = 0.12; this.fx.sparks(at, 5, AMB, 32); this.c.audio.play("hit"); if (f.hp <= 0) this.kill(f);
  }
  private kill(f: Foe) {
    if (f.dead) return; f.dead = true; this.scrap(f); const big = f.kind === "dart" ? 1 : f.kind === "stinger" || f.kind === "mine" ? 0.8 : f.kind === "lancer" ? 1.5 : f.kind === "mauler" ? 1.8 : f.pts > 1000 ? 4.5 : 2; this.fx.explode(f.pos, big); this.c.audio.play(big > 3 ? "bigboom" : "boom", 1.1 - f.pos.distanceTo(this.pos) / 900);
    this.combo = this.comboT > 0 ? this.combo + 1 : 1; this.comboT = 5; const pts = Math.round(f.pts * (1 + (Math.min(this.combo, 8) - 1) * 0.25)); this.score += pts; this.kills++; this.pulse = Math.min(100, this.pulse + (f.pts <= 200 ? (f.kind === "mine" ? 4 : 10) : 22)); this.c.hud.pop(`+${pts}  ${f.name}`, this.combo > 1 ? `×${this.combo} chain` : ""); this.c.engine.shake = Math.max(this.c.engine.shake, clamp(big * 0.4 - f.pos.distanceTo(this.pos) / 900, 0, 1)); f.onDie?.();
  }
  hurt(n: number, crash = false) {
    if (this.inv > 0 || this.done || this.hp <= 0) return; if (this.rollT > 0 && !crash) return; if (crash) this.inv = 0.8; if (this.c.god) return;
    n *= this.threat * (crash ? this.k.crash : 1); const a = Math.min(this.sh, n); this.sh -= a; this.hp -= n - a; this.regen = this.k.wait; this.c.engine.hurt = Math.min(1, this.c.engine.hurt + 0.2 + n * 0.02); this.c.engine.shake = Math.max(this.c.engine.shake, 0.35 + n * 0.015); this.c.audio.play("hurt", 0.7);
    if (this.hp <= 0) { this.hp = 0; this.fx.explode(this.pos, 3); this.c.audio.play("bigboom"); this.jet.obj.visible = false; this.endT = 2.4; }
  }

  // ---------------------------------------------------------------- frame
  update(dt: number) {
    this.time += dt; const { input: I, engine: E, audio: A } = this.c, demo = this.id === "attract", live = this.hp > 0 && !demo;
    if (this.endT > 0 && (this.endT -= dt) <= 0) this.done = "lose";
    if (this.endT > 0) { /* the mission is already lost: stop the script */ } else if (typeof this.wait === "number") { this.wait -= dt; if (this.wait <= 0) this.wait = this.script.next().value ?? 1e9; } else if (this.wait()) this.wait = this.script.next().value ?? 1e9;

    // steering
    let ix = 0, iy = 0;
    if (demo) { ix = -0.16; iy = (250 - this.pos.y) * 0.004 - this.pitch; }
    else if (live) {
      ix = (I.down("KeyD", "ArrowRight") ? 1 : 0) - (I.down("KeyA", "ArrowLeft") ? 1 : 0); iy = (I.down("KeyW", "ArrowUp") ? 1 : 0) - (I.down("KeyS", "ArrowDown") ? 1 : 0);
      if (!ix && !iy && I.mouseAt > 0) { const dz = (v: number) => Math.sign(v) * clamp((Math.abs(v) - 0.06) / 0.7, 0, 1); ix = dz(I.mx); iy = dz(I.my); }
      if (!iy && I.mouseAt < 0) iy = -this.pitch * 0.5;
    }
    const R = Math.hypot(this.pos.x, this.pos.z), out = R > this.limit; if (out && live) { const a = Math.atan2(this.pos.x, this.pos.z) - this.yaw; ix = clamp(-Math.atan2(Math.sin(a), Math.cos(a)) * 2, -1, 1); }
    this.sx = damp(this.sx, ix, 6, dt); this.sy = damp(this.sy, iy, 6, dt); const boosting = live && I.down("ShiftLeft", "ShiftRight") && this.boost > 1, brake = live && I.down("ControlLeft", "KeyC");
    this.boost = clamp(this.boost + (boosting ? -26 : 15) * dt, 0, 100); this.sp = damp(this.sp, demo ? 70 : boosting ? 215 : brake ? 62 : 115, 2.6, dt);
    this.yaw -= this.sx * (brake ? 1.5 : 1.12) * dt; this.pitch = clamp(this.pitch + this.sy * 1.0 * dt, -1.15, 1.15); if (this.pos.y > 620) this.pitch = damp(this.pitch, -0.25, 2, dt);
    if (live && this.rollT <= 0 && I.hit("KeyQ", "KeyE")) { this.rollT = 0.62; this.rollDir = I.hit("KeyQ") ? 1 : -1; A.play("dash"); for (const m of this.missiles) if (!m.mine && m.p.distanceTo(this.pos) < 220) m.turn = 0; }
    this.rollT = Math.max(0, this.rollT - dt); this.roll = damp(this.roll, -this.sx * 1.05, 5, dt); const spin = this.rollT > 0 ? (1 - this.rollT / 0.62) * 6.283 * this.rollDir : 0;
    this.jet.obj.rotation.set(this.pitch + this.sy * 0.14, this.yaw - this.sx * 0.12, this.roll + spin, "YXZ"); this.fwd.set(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, "YXZ")); const right = V(1, 0, 0).applyEuler(new THREE.Euler(0, this.yaw, 0));
    if (this.hp > 0) { this.pos.addScaledVector(this.fwd, this.sp * dt); if (this.rollT > 0) this.pos.addScaledVector(right, -this.rollDir * 62 * dt); }
    this.inv = Math.max(0, this.inv - dt); if (this.pos.y < 9) { this.pos.y = 9; this.pitch = Math.max(this.pitch, 0.35); this.hurt(14, true); }
    const n = this.city?.collide(this.pos, 4.5); if (n) { this.hurt(22, true); this.fx.sparks(this.pos, 22, AMB, 60); if (n.y) this.pitch = 0.4; else { const s = Math.sign(right.dot(n)) || 1; this.yaw -= s * dt * 5; this.pos.addScaledVector(n, 1.2); } }
    this.jet.obj.position.copy(this.pos); if ((this.regen -= dt) < 0) this.sh = Math.min(this.k.shield, this.sh + this.k.regen * dt); if ((this.comboT -= dt) < 0) this.combo = 0;
    this.jet.animate(dt, { power: this.hp <= 0 ? 0 : boosting ? 1 : brake ? 0.08 : 0.42, pitch: this.sy, roll: this.sx, brake, gear: demo ? 0 : clamp(1.5 - this.time * 0.75, 0, 1) }); this.trails.forEach((t, i) => t.push(V(i ? 11.7 : -11.7, 0.62, -5.6).applyQuaternion(this.jet.obj.quaternion).add(this.pos)));
    if (live && this.health < 0.35 && (this.smokeT -= dt) < 0) { this.smokeT = 0.04; this.fx.smoke.emit(this.pos, 0, 6, 0, 1.2, 4, 12, 0.05, 0.05, 0.06, 0.6); }

    // weapons
    const vis = this.alive(), score = (f: Foe) => S.subVectors(f.pos, this.pos).normalize().dot(this.fwd); this.gunT -= dt; this.msT -= dt; if (this.msT < 0 && this.ammo < this.k.ammo) { this.ammo++; this.msT = this.k.reload; }
    if (live && this.gunT < 0 && (I.down("Space") || I.btn[0])) {
      this.gunT = 0.075; this.side *= -1; this.jet.fire(this.side); this.shots++; let aim = this.fwd.clone(), best = 0.985; const muzzle = V(this.side * 0.8, -0.5, -7.6).applyQuaternion(this.jet.obj.quaternion).add(this.pos);
      for (const f of vis) { const d = f.pos.distanceTo(this.pos); if (d > 750 || f.shield) continue; const l = f.pos.clone().addScaledVector(f.vel, d / 760).sub(this.pos).normalize(), q = Math.max(l.dot(this.fwd), score(f)); if (q > best) { best = q; aim = f.pos.clone().addScaledVector(f.vel, d / 760).sub(muzzle).normalize(); } }
      this.bolts.fire(muzzle, aim.multiplyScalar(760), this.k.gun, true, CY, 0.75, 13, 1.1); this.fx.glow.emit(muzzle, this.fwd.x * this.sp, this.fwd.y * this.sp, this.fwd.z * this.sp, 0.05, 4, 1, 1, 2.5, 3); A.play("gun", 0.8);
    }
    this.lockT -= dt; const locked: Foe[] = [];
    if (live) { for (const f of [...vis].sort((a, b) => score(b) - score(a))) { const on = !f.shield && score(f) > 0.88 && f.pos.distanceTo(this.pos) < 900 && locked.length < 4; if (on) { const was = f.lock; f.lock = Math.min(1, f.lock + dt * 1.9); locked.push(f); if (was < 1 && f.lock >= 1) A.play("lock"); } else f.lock = 0; }
      if (I.hit("KeyF", "M2") && this.ammo > 0) { const t = locked.filter(f => f.lock >= 1), list: (Foe | null)[] = t.length ? t : [null]; for (const f of list) if (this.ammo > 0) { this.ammo--; this.side *= -1; this.launch(V(this.side * 4.5, -0.8, 0).applyQuaternion(this.jet.obj.quaternion).add(this.pos), f, true, this.fwd.clone().addScaledVector(right, this.side * 0.22)); } this.msT = this.k.reload; }
      if (I.hit("KeyX", "KeyR") && this.pulse >= 100) { this.pulse = 0; A.play("pulse"); this.fx.ring(this.pos, this.k.reach, CY, 0.9); this.fx.ring(this.pos, this.k.reach, CY, 1.1, true); E.flash = 0.3; E.shake = 0.8; for (const f of vis) if (f.pos.distanceTo(this.pos) < this.k.reach) this.damage(f, this.k.pulse, f.pos); for (const b of this.bolts.list) if (!b.mine) b.life = 0; for (const m of this.missiles) if (!m.mine) m.dead = true; } }

    for (const f of this.foes) if (!f.dead) f.think(f, dt); for (const h of this.hooks) h(dt); this.foes = this.foes.filter(f => !f.dead);
    this.bolts.update(dt, (b: Bolt) => {
      if (b.mine) { for (const f of this.foes) if (!f.dead && segDist(b.o, b.p, f.pos) < f.r) { this.hits++; this.damage(f, b.dmg, b.p); return true; } }
      else if (this.hp > 0 && segDist(b.o, b.p, this.pos) < 3.6 + b.w * 0.4) { if (this.rollT > 0) return false; this.fx.sparks(b.p, 8, RED, 30); this.hurt(b.dmg); return true; }
      if (b.p.y < 0) return true; if (this.city && b.p.y < 290 && this.city.height(b.p.x, b.p.z, 0) > b.p.y) { this.fx.sparks(b.p, 3, AMB, 18); return true; } return false;
    });
    this.moveMissiles(dt);

    // camera
    const back = lerp(17.5, 24, clamp((this.sp - 100) / 110, 0, 1)); if (demo) { const a = this.time * 0.16; this.camP.copy(this.pos).add(V(Math.cos(a) * 26, 7 + Math.sin(a * 0.7) * 5, Math.sin(a) * 26)); E.camera.position.copy(this.camP); E.camera.up.set(0, 1, 0); E.camera.lookAt(this.pos.clone().add(V(0, 1.5, 0))); E.setFov(48); }
    else { const w = this.pos.clone().addScaledVector(this.fwd, -back).add(V(0, 5.6, 0)); this.camP.lerp(w, 1 - Math.exp(-dt * 9)); if (this.camP.distanceTo(w) > 60) this.camP.copy(w); if (this.camP.y < 5) this.camP.y = 5; E.camera.position.copy(this.camP); this.camUp.lerp(V(0, 1, 0).addScaledVector(right, this.sx * 0.24), 1 - Math.exp(-dt * 5)).normalize(); E.camera.up.copy(this.camUp); E.camera.lookAt(this.pos.clone().addScaledVector(this.fwd, 70).add(V(0, 3, 0))); E.camera.up.set(0, 1, 0); E.setFov(lerp(64, 84, clamp((this.sp - 115) / 100, 0, 1))); }
    E.speed = demo ? 0 : clamp((this.sp - 125) / 90, 0, 1); A.engine(demo || this.hp <= 0 ? 0 : clamp((this.sp - 40) / 170, 0.1, 1)); E.camera.updateMatrixWorld();
    if (this.hp > 0) { const q = V(0, -0.8, 9).applyQuaternion(this.jet.obj.quaternion).add(this.pos), far = q.distanceTo(E.camera.position); q.project(E.camera); if (q.z < 1) E.heat.set((q.x + 1) / 2, (q.y + 1) / 2, 2 / far, demo ? 0.5 : 0.6 + E.speed * 0.5); }
    for (const t of this.trails) t.update(E.camera.position, 0.25 + Math.abs(this.sx) * 0.7 + E.speed * 0.5); for (const f of this.foes) f.trail?.update(E.camera.position);
    this.fx.update(dt, innerHeight * E.scale / (2 * Math.tan(E.camera.fov * Math.PI / 360))); this.world.update(dt, E.camera, this.pos.clone().addScaledVector(this.fwd, demo ? 0 : 130)); this.out = out;
  }
  private out = false; warn = 0;
  private moveMissiles(dt: number) {
    this.warn = 1e9;
    for (const m of this.missiles) {
      const tp = m.mine ? (m.to && !m.to.dead ? m.to.pos : null) : this.pos; m.sp = Math.min(m.sp + dt * 260, m.mine ? 400 : 185); if (tp) { S.subVectors(tp, m.p).normalize(); m.d.lerp(S, 1 - Math.exp(-dt * m.turn)).normalize(); } const o = m.p.clone(); m.p.addScaledVector(m.d, m.sp * dt); m.life -= dt; m.tr.push(m.p); m.tr.update(this.c.engine.camera.position); this.fx.glow.emit(m.p, 0, 0, 0, 0.12, 5, 1, 3, 2, 1.2); if (Math.random() < 0.6) this.fx.smoke.emit(m.p, rand(-3, 3), rand(-3, 3), rand(-3, 3), 0.9, 1.8, 6, 0.4, 0.4, 0.44, 0.28);
      let boom = m.life < 0 || m.p.y < 0 || !!(this.city && this.city.height(m.p.x, m.p.z, 0) > m.p.y);
      if (m.mine) { for (const f of this.foes) if (!f.dead && segDist(o, m.p, f.pos) < f.r + 3) { this.hits++; this.damage(f, this.k.missile, m.p); boom = true; break; } } else { const d = segDist(o, m.p, this.pos); if (m.turn > 0) this.warn = Math.min(this.warn, d); if (d < 6 && this.hp > 0 && this.rollT <= 0) { this.hurt(20); boom = true; } }
      if (boom && !m.dead) { m.dead = true; this.fx.explode(m.p, 0.6); this.c.audio.play("boom", 0.5 - m.p.distanceTo(this.pos) / 1200); } if (m.dead) m.tr.remove();
    }
    this.missiles = this.missiles.filter(m => !m.dead); if (this.warn < 450 && this.hp > 0 && Math.floor(this.time * 6) !== Math.floor((this.time - dt) * 6)) this.c.audio.play("warn");
  }
  draw(g: CanvasRenderingContext2D, w: number, h: number) {
    const H = this.c.hud, cam = this.c.engine.camera, pr = (p: THREE.Vector3) => { const v = p.clone().project(cam); return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, ok: v.z < 1 && Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.95, b: v.z >= 1, nx: v.x, ny: v.y }; };
    if (this.hp > 0) { const a = pr(this.pos.clone().addScaledVector(this.fwd, 420)), b = pr(this.pos.clone().addScaledVector(this.fwd, 130)); H.reticle(g, a.x, a.y, b.x, b.y); }
    for (const f of this.foes) { const q = pr(f.pos), d = f.pos.distanceTo(this.pos); if (q.ok) { const s = clamp(f.r * h / d * 0.95, 13, 130); H.bracket(g, q.x, q.y, s, f.shield ? "#b98aa5" : f.kind === "part" ? "#ffb648" : "#ff5a86", f.hp / f.max, f.lock, f.shield ? "SHIELDED" : d < 260 || f.kind !== "dart" ? f.name : "", d); } else if (f.kind !== "mine") H.arrow(g, w, h, q.b ? -q.nx : q.nx, q.b ? -q.ny : q.ny, f.kind === "part" ? "#ffb648" : "#ff5a86"); }
    for (const a of this.allies) if (!a.dead) { const q = pr(a.pos.clone().add(V(0, 21, 0))); if (q.ok) H.mini(g, q.x, q.y, 76, a.hp / a.max, "#6fe9f7", a.name); else H.arrow(g, w, h, q.b ? -q.nx : q.nx, q.b ? -q.ny : q.ny, "#6fe9f7"); }
    if (this.timer) H.text(g, this.timer, 36, 70, 17, "#ffcf9f");
    H.radar(g, 92, h - 100, 68, this.yaw, [...this.allies.filter(a => !a.dead).map(a => ({ x: a.pos.x - this.pos.x, z: a.pos.z - this.pos.z, c: "#6fe9f7" })), ...this.foes.map(f => ({ x: f.pos.x - this.pos.x, z: f.pos.z - this.pos.z, c: f.kind === "part" ? "#ffb648" : "#ff5a86" }))], 900);
    H.vitals(g, w, h, [["HULL", this.health, this.health < 0.35 ? "#ff5a5a" : "#f1ead9"], ["SHIELD", this.sh / this.k.shield, "#4fd8e8"], ["BOOST", this.boost / 100, "#e08a4e"]]); H.slots(g, w, h, this.ammo, this.k.ammo, "MISSILES", this.pulse / 100, "TEMPEST PULSE", "X");
    H.top(g, w, this.objective, this.score, this.combo); if (this.bossName) H.boss(g, w, this.bossName, this.bossHp()); if (this.warn < 450 && this.time % 0.34 < 0.2) H.alert(g, w, h, "MISSILE INCOMING · ROLL WITH Q / E"); else if (this.out) H.alert(g, w, h, "LEAVING THE COMBAT ZONE · TURNING BACK");
  }
  cheat() { const f = this.foes.find(f => !f.dead && !f.shield); if (f) this.damage(f, 1e4, f.pos); }
  dispose() { this.c.audio.engine(0); this.c.engine.speed = 0; disposeScene(this.scene); }
}
