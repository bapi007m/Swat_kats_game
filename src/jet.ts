import * as THREE from "three";
import { Kit, box, cone, cyl, glow, loft, makeHero, plate, sph, std, tor } from "./models";
import { clamp, damp } from "./engine";
import type { Gear } from "./gear";

/** Lacquered paint with panel lines, rivets, wear and engine soot, all computed from the model's own coordinates. */
function paint(color: number, metalness: number, roughness: number, wear = 1, livery = false) {
  const m = new THREE.MeshPhysicalMaterial({ color, metalness, roughness, clearcoat: 0.18, clearcoatRoughness: 0.5, specularIntensity: 0.45 });
  m.customProgramCacheKey = () => "halcyon-paint" + wear + livery;
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 jP,jN;").replace("#include <begin_vertex>", "#include <begin_vertex>\njP=position; jN=normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 jP,jN; float jSeam,jWear,jMetal;
      float js(float e,float v){ return smoothstep(-.012-fwidth(v),.012+fwidth(v),v-e); }
      float jh(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
      float jn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(jh(i),jh(i+vec2(1,0)),f.x),mix(jh(i+vec2(0,1)),jh(i+vec2(1,1)),f.x),f.y); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
      jMetal=0.;
      if(${livery}){ float ax=abs(jP.x); vec3 deep=vec3(.006,.17,.2),gold=vec3(.86,.44,.13); float tealK,goldK;
        float wing=ax*.86+jP.z*.34, body=1.-js(3.2,ax), fin=step(ax,.32)*step(1.3,jP.y), fv=jP.y-jP.z*.3;
        float sweep=.02+.2*smoothstep(-10.,2.,jP.z)-.16*smoothstep(2.,7.,jP.z); // the belly line rises along the flank
        float t1=js(5.7,wing)*(1.-body),g1=js(5.42,wing)*(1.-js(5.6,wing))*(1.-body);
        float t2=(1.-js(sweep-.1,jP.y))*body,g2=js(sweep-.1,jP.y)*(1.-js(sweep-.03,jP.y))*body*(1.-step(.5,jN.y));
        float t3=js(1.05,fv)*fin,g3=js(.86,fv)*(1.-js(.99,fv))*fin, t4=1.-js(-10.6,jP.z),g4=js(-10.52,jP.z)*(1.-js(-10.4,jP.z));
        tealK=max(max(t1,t2),max(t3,t4)); goldK=max(max(g1,g2),max(g3,g4)); diffuseColor.rgb=mix(mix(diffuseColor.rgb,deep,tealK),gold,goldK); jMetal=max(goldK*.7,tealK*.3); }
      { vec2 q=vec2(abs(jN.y)>.5?jP.x:jP.y+7.3,jP.z); float row=floor(q.y/1.9); vec2 aa=vec2(length(vec2(dFdx(q.x),dFdy(q.x))),length(vec2(dFdx(q.y),dFdy(q.y))))+1e-4;
        vec2 c=vec2((q.x+jh(vec2(row,3.))*2.6)/2.7,q.y/1.9),f=fract(c),e=min(f,1.-f)*vec2(2.7,1.9); float far=1.-smoothstep(.03,.12,max(aa.x,aa.y));
        vec2 ln=1.-smoothstep(vec2(.008),vec2(.008)+aa*1.3,e); jSeam=max(ln.x*step(.4,jh(vec2(row,floor(c.x+.5)+9.))),ln.y)*far;
        vec2 rv=vec2(fract(q.x/.17)-.5,fract(q.y/.17)-.5)*.17; float r1=length(vec2(e.x-.07,rv.y)),r2=length(vec2(e.y-.07,rv.x)); float riv=(1.-smoothstep(.014,.014+max(aa.x,aa.y),min(r1,r2)))*far;
        float n=jn(q*2.1)*.6+jn(q*7.)*.4; jWear=smoothstep(.76,.9,n)*(1.-smoothstep(0.,.16,min(e.x,e.y)))*${wear.toFixed(1)}*far;
        diffuseColor.rgb*=.97+.05*jh(floor(c)); diffuseColor.rgb*=.95+.1*n;
        diffuseColor.rgb*=1.-jSeam*.42; diffuseColor.rgb*=1.-riv*.16; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.43,.43),jWear*.35);
        float soot=smoothstep(2.6,6.4,jP.z)*(.35+.65*jn(vec2(q.x*5.,q.y*.7))); diffuseColor.rgb*=1.-soot*.5; }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+jSeam*.4-jWear*.08,.05,1.);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*.07; // keeps the shape readable when backlit")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor=mix(max(metalnessFactor,jMetal),.9,jWear*.6);");
  };
  return m;
}
/** A loft with extra rings on a smooth curve through the given ones, so bodies flow and meet cleanly. */
function sleek(S: [number, number, number, number, number?][], seg = 48, steps = 7) {
  const out: [number, number, number, number, number][] = [], at = (i: number, j: number) => S[clamp(i, 0, S.length - 1)]![j] ?? 2;
  for (let i = 0; i < S.length - 1; i++) for (let q = 0; q < steps; q++) {
    const t = q / steps, c = (j: number) => { const d = at(i + 1, 0) - at(i, 0), m = (k: number) => k <= 0 || k >= S.length - 1 ? 0 : (at(k + 1, j) - at(k - 1, j)) / (at(k + 1, 0) - at(k - 1, 0)) * d, a = i === 0 ? at(1, j) - at(0, j) : m(i), b = i === S.length - 2 ? at(i + 1, j) - at(i, j) : m(i + 1), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * at(i, j) + (t3 - 2 * t2 + t) * a + (3 * t2 - 2 * t3) * at(i + 1, j) + (t3 - t2) * b; };
    out.push([at(i, 0) + (at(i + 1, 0) - at(i, 0)) * t, Math.max(0.01, c(1)), Math.max(0.01, c(2)), c(3), c(4)]);
  }
  out.push([at(S.length - 1, 0), at(S.length - 1, 1), at(S.length - 1, 2), at(S.length - 1, 3), at(S.length - 1, 4)]); return loft(out, seg);
}
/** Thin curved wing from [span, leading z, trailing z, height, thickness] stations, smoothed along the span. */
function foil(S: [number, number, number, number, number][], side = 1, steps = 8, ring = 28) {
  const curve = new THREE.CatmullRomCurve3(S.map(q => new THREE.Vector3(q[0], q[1], q[2])), false, "centripetal"), extra = new THREE.CatmullRomCurve3(S.map(q => new THREE.Vector3(q[0], q[3], q[4])), false, "centripetal");
  const n = (S.length - 1) * steps, P: number[] = [], I: number[] = [];
  for (let i = 0; i <= n; i++) { const a = curve.getPoint(i / n), b = extra.getPoint(i / n); for (let j = 0; j < ring; j++) { const w = j / ring * Math.PI * 2, c = (1 - Math.cos(w)) / 2, h = Math.sin(w) * Math.sqrt(Math.max(0, 1 - c * 0.92)) * 0.62; P.push(a.x * side, b.y + h * b.z, a.y + (a.z - a.y) * c); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < ring; j++) { const a = i * ring + j, b = i * ring + (j + 1) % ring, c = a + ring, d = b + ring; if (side > 0) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d); }
  const c = P.length / 3, l = n * ring; P.push(S[S.length - 1]![0] * side, S[S.length - 1]![3], (S[S.length - 1]![1] + S[S.length - 1]![2]) / 2); for (let j = 0; j < ring; j++) { if (side > 0) I.push(l + j, l + (j + 1) % ring, c); else I.push(l + j, c, l + (j + 1) % ring); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
/** Exhaust plume: bright near the nozzle, with standing shock diamonds. */
function plume(core: boolean) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { p: { value: 0.4 }, t: { value: 0 } },
    vertexShader: "varying float z; varying vec3 n,v; void main(){ z=position.z; vec4 m=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }",
    fragmentShader: `varying float z; varying vec3 n,v; uniform float p,t; void main(){ float f=abs(dot(normalize(n),v)),a=pow(1.-z,${core ? "1.3" : "2."}); a*=.72+.28*sin(z*${core ? "26." : "15."}-t*9.); vec3 c=mix(vec3(.08,.45,1.),vec3(.5,1.3,1.5),pow(1.-z,3.)); gl_FragColor=vec4(c*a*(.25+.75*f)*(.45+p*.75)*${core ? "1.15" : ".6"},1.); }` });
}

export interface Pose { power: number; pitch: number; roll: number; brake: boolean; gear: number }

/** Halcyon: forward-swept wings, canards, one tall fin with a ring thruster. */
export class Jet {
  obj = new THREE.Group(); heat = 0; recoil = [0, 0];
  private flames: { m: THREE.Mesh; k: number }[] = []; private fans: THREE.Group[] = []; private flaps: THREE.Group[] = []; private canards: THREE.Group[] = []; private brakes: THREE.Group[] = []; private legs: THREE.Group[] = []; private guns: THREE.Group[] = [];
  private petals: THREE.InstancedMesh; private petalMat = std(0x4a4744, 0.95, 0.36, { emissive: 0xff5a18, emissiveIntensity: 0 }); private gunMat = std(0x59646a, 0.9, 0.3, { emissive: 0xff4a10, emissiveIntensity: 0 });
  private power = 0.3; private open = -1; private air = 0; private sx = 0; private sy = 0; private fit: THREE.Group | null = null; private t = 0;

  constructor() {
    const skin = paint(0xc9d0d0, 0.04, 0.52, 0.6, true), panel = paint(0xc9d0d0, 0.04, 0.52, 0.3), deep = paint(0x13737c, 0.3, 0.34, 0.4), gold = std(0xc98a3e, 0.95, 0.26), dark = std(0x10151a, 0.75, 0.46), steel = std(0x9aa6aa, 0.95, 0.26), rubber = std(0x15171a, 0, 0.85), hot = glow(0x5cf0ff, 1.5), black = new THREE.MeshBasicMaterial({ color: 0x020405 });
    const k = new Kit(), add = (g: THREE.Object3D, x: number, y: number, z: number) => { g.position.set(x, y, z); this.obj.add(g); return g; };
    // one chined body from needle nose to flat tail; the engines swell out of it
    k.add(skin, sleek([[-12.8, 0.03, 0.03, -0.2], [-10.8, 0.4, 0.2, -0.16, 1.7], [-8.2, 0.84, 0.44, -0.05, 1.65], [-5.6, 1.24, 0.76, 0.08, 1.7], [-2.6, 1.75, 0.96, 0.12, 1.85], [1, 2.45, 0.94, 0.1, 2.1], [4, 2.6, 0.74, 0.05, 2.3], [6.3, 2.2, 0.36, 0.02, 2.4]], 64));
    k.pair(skin, sleek([[-1.6, 0.35, 0.2, 0.2], [0.4, 0.82, 0.72, 0.08], [3.6, 0.9, 0.8, 0.02], [6.2, 0.7, 0.68, 0]], 40), [1.5, 0, 0]);
    // cheek intakes tucked under the wing roots
    k.pair(skin, sleek([[-3.5, 0.5, 0.4, 0, 3.2], [-2.2, 0.6, 0.5, 0.02, 3.2], [0.4, 0.62, 0.48, 0.06, 3], [3, 0.4, 0.2, 0.2, 2.4]], 40), [1.95, -0.36, 0]).pair(black, new THREE.CircleGeometry(0.62, 32).rotateY(Math.PI), [1.95, -0.36, -1.9], [0, 0, 0], [0.86, 0.7, 1]).pair(gold, sleek([[-3.56, 0.505, 0.405, 0, 3.2], [-3.4, 0.525, 0.425, 0, 3.2]], 40, 2), [1.95, -0.36, 0]);
    // crescent wings that sweep forward, a raked fin, and small belly strakes
    for (const s of [1, -1]) { k.add(skin, foil([[0.7, -4.4, 5.3, 0.06, 0.34], [2.4, -2.5, 4.7, 0.05, 0.38], [4.2, -2.3, 3.0, 0.08, 0.3], [7.2, -3.5, 0.3, 0.2, 0.2], [10.2, -5.4, -3.0, 0.42, 0.11], [11.8, -6.9, -5.4, 0.62, 0.04]], s)); k.add(deep, foil([[0, 1.9, 5.4, 0, 0.16], [0.8, 3.4, 5.9, 0, 0.1], [1.3, 4.7, 6.2, 0, 0.04]], 1, 5), [s * 1.55, -0.55, 0], [0, 0, s > 0 ? -1.1 : -Math.PI + 1.1]); }
    k.add(skin, foil([[0.6, -0.4, 5.9, 0, 0.3], [1.3, 1.7, 6.1, 0, 0.27], [2.8, 4.0, 6.9, 0, 0.17], [4.2, 5.9, 7.8, 0, 0.06]]), [0, 0, 0], [0, 0, Math.PI / 2]);
    // tail: three glowing engines
    k.pair(hot, new THREE.CircleGeometry(0.42, 28), [1.5, 0, 6.15]).pair(dark, new THREE.CylinderGeometry(0.62, 0.62, 0.7, 28, 1, true).rotateX(Math.PI / 2), [1.5, 0, 6.1]);
    k.add(dark, tor(0.5, 0.12, 44), [0, 0.86, 6.0]).add(gold, tor(0.53, 0.045, 44), [0, 0.86, 6.1]).add(hot, tor(0.36, 0.035, 40), [0, 0.86, 6.1]).add(steel, sph(0.13), [0, 0.86, 6.0], [0, 0, 0], [1, 1, 1.8]);
    k.pair(hot, box(0.04, 0.03, 1.5), [0.95, 0.42, -6.2], [0, -0.17, 0]).pair(glow(0xff8a3c, 2.6), sph(0.07), [11.75, 0.62, -6.2]);
    // cockpit: liner, seats, instruments, crew, tinted glass
    k.add(dark, sleek([[-6.9, 0.3, 0.25, 0.5], [-5, 0.52, 0.42, 0.62], [-3, 0.54, 0.44, 0.72], [-1, 0.32, 0.28, 0.86]])).add(rubber, box(0.38, 0.5, 0.12), [0, 1.14, -4.42], [0.16, 0, 0]).add(rubber, box(0.38, 0.5, 0.12), [0, 1.26, -2.52], [0.16, 0, 0]);
    k.add(dark, box(0.5, 0.14, 0.26), [0, 0.98, -5.85]).add(hot, box(0.32, 0.07, 0.03), [0, 1.02, -5.7], [-0.4, 0, 0]).add(glow(0xffa040, 1.4), box(0.28, 0.07, 0.03), [0, 1.14, -3.86], [-0.4, 0, 0]);
    this.obj.add(k.build());
    ([["pim", -4.88, 0.98], ["brannock", -2.98, 1.08]] as const).forEach(([w, z, y]) => { const h = makeHero(w).head!; h.removeFromParent(); h.scale.setScalar(0.37); h.traverse(o => { o.castShadow = false; }); add(h, 0, y, z); });
    const glass = new THREE.Mesh(sleek([[-8.1, 0.06, 0.04, 0.33], [-6.8, 0.42, 0.42, 0.44], [-5, 0.66, 0.78, 0.64], [-3, 0.67, 0.84, 0.76], [-1, 0.42, 0.52, 0.88], [1.1, 0.05, 0.06, 0.98]], 48), new THREE.MeshPhysicalMaterial({ color: 0x06303a, metalness: 0.4, roughness: 0.1, transparent: true, opacity: 0.66, envMapIntensity: 2.4, specularIntensity: 0.6 })); this.obj.add(glass);
    const bow = new THREE.Mesh(sleek([[-3.98, 0.675, 0.835, 0.7], [-3.9, 0.68, 0.84, 0.705]], 48, 2), dark); this.obj.add(bow);
    // moving parts
    for (const s of [1, -1]) {
      const f = new Kit().add(deep, foil([[0, -0.12, 0.28, 0, 0.05], [1.9, -0.12, 0.5, 0, 0.07], [3.9, -0.1, 0.26, 0, 0.04]], s, 4, 18)).build(); f.rotation.order = "YXZ"; f.rotation.y = s * 0.7; f.rotation.z = s * 0.035; add(f, s * 4.7, 0.11, 2.45); this.flaps.push(f);
      const c = new Kit().add(deep, foil([[0, -1.1, 0.7, 0, 0.12], [1.2, -0.2, 0.75, 0.05, 0.08], [2.3, 0.75, 1.15, 0.12, 0.03]], s, 5)).build(); add(c, s * 0.95, 0.12, -5.7); this.canards.push(c);
      const b = new Kit().add(panel, plate([[-0.3, 0], [0.3, 0], [0.22, 1.5], [-0.22, 1.5]], 0.04)).add(steel, cyl(0.035, 0.035, 0.7, 8), [0, -0.3, 0.8], [0.35, 0, 0]).build(); b.rotation.z = -s * 0.3; add(b, s * 0.78, 0.98, 0.6); this.brakes.push(b);
      const g = new Kit().add(this.gunMat, cyl(0.085, 0.1, 3.2, 16), [0, 0, 0], [Math.PI / 2, 0, 0]).add(this.gunMat, cyl(0.14, 0.14, 0.4, 16), [0, 0, -1.5], [Math.PI / 2, 0, 0]).build(); add(g, s * 0.8, -0.5, -5.6); this.guns.push(g);
      const n = new Kit(); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; n.add(steel, box(0.09, 0.5, 0.02), [Math.sin(a) * 0.42, Math.cos(a) * 0.42, 0], [0, 0.65, -a]); } n.add(gold, cone(0.17, 0.42, 20), [0, 0, -0.16], [-Math.PI / 2, 0, 0]); const fan = n.build(); fan.scale.set(0.72, 0.62, 0.7); this.fans.push(add(fan, s * 1.95, -0.36, -2.2) as THREE.Group);
    }
    const leg = (x: number, y: number, z: number, len: number, r: number, twin: boolean) => { const l = new Kit().add(steel, cyl(0.09, 0.12, len, 14), [0, -len / 2, 0]).add(steel, cyl(0.15, 0.17, len * 0.5, 14), [0, -len * 0.22, 0]).add(steel, cyl(0.05, 0.05, len * 0.8, 10), [0, -len * 0.4, 0.28], [0.55, 0, 0]); for (const o of twin ? [-0.2, 0.2] : [0]) l.add(rubber, new THREE.TorusGeometry(r * 0.72, r * 0.28, 12, 28), [o, -len, 0], [0, Math.PI / 2, 0]).add(gold, cyl(r * 0.5, r * 0.5, 0.16, 20), [o, -len, 0], [0, 0, Math.PI / 2]); this.legs.push(add(l.build(), x, y, z) as THREE.Group); };
    leg(0, -0.5, -5.2, 1.4, 0.4, true); leg(2.05, -0.6, 1.4, 1.2, 0.5, false); leg(-2.05, -0.6, 1.4, 1.2, 0.5, false);
    this.petals = new THREE.InstancedMesh(box(0.05, 0.36, 0.95).translate(0, 0, 0.47), this.petalMat, 24); this.petals.castShadow = true; this.petals.frustumCulled = false; this.obj.add(this.petals);
    for (const [x, y, z, r, q] of [[1.5, 0, 6.5, 0.42, 1], [-1.5, 0, 6.5, 0.42, 1], [0, 0.86, 6.1, 0.34, 0.55]] as const) for (const core of [false, true]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.02, r * (core ? 0.5 : 1), 1, 24, 10, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), plume(core)); add(m, x, y, z); this.flames.push({ m, k: q * (core ? 0.62 : 1) }); }
    this.animate(0, { power: 0, pitch: 0, roll: 0, brake: false, gear: 0 });
  }
  /** Fit the hangar upgrades, replacing any earlier set. */
  equip(g: Gear) {
    if (this.fit) { this.fit.removeFromParent(); this.fit.traverse((o: any) => { o.geometry?.dispose(); o.material?.dispose(); }); }
    this.fit = fitHalcyon(g); this.obj.add(this.fit);
  }
  fire(side: number) { this.recoil[side > 0 ? 0 : 1] = 1; this.heat = Math.min(1, this.heat + 0.035); }
  animate(dt: number, p: Pose) {
    this.t += dt; this.power = damp(this.power, p.power, 5, dt); this.air = damp(this.air, p.brake ? 1 : 0, 7, dt); this.sx = damp(this.sx, p.roll, 12, dt); this.sy = damp(this.sy, p.pitch, 12, dt); this.heat = Math.max(0, this.heat - dt * 0.35);
    this.flaps.forEach((f, i) => { f.rotation.x = clamp(-this.sy * 0.4 + (i ? 1 : -1) * this.sx * 0.42 + this.air * 0.3, -0.6, 0.6); }); this.canards.forEach(c => { c.rotation.x = this.sy * 0.32; }); this.brakes.forEach(b => { b.rotation.x = -this.air * 0.95; });
    this.guns.forEach((g, i) => { this.recoil[i] = Math.max(0, this.recoil[i]! - dt * 14); g.position.z = -5.6 + this.recoil[i]! * 0.4; }); this.gunMat.emissiveIntensity = this.heat * this.heat * 1.6;
    this.fans.forEach((f, i) => { f.rotation.z += dt * (6 + this.power * 26) * (i ? -1 : 1); });
    this.legs.forEach((l, i) => { l.visible = p.gear > 0.02; l.rotation.x = (1 - p.gear) * (i ? -1.5 : 1.5); });
    this.petalMat.emissiveIntensity = 0.04 + this.power * this.power * 1.1;
    if (Math.abs(this.power - this.open) > 0.004) { this.open = this.power; const d = new THREE.Object3D(); d.rotation.order = "ZYX"; for (let i = 0; i < 24; i++) { const a = (i % 12) / 12 * Math.PI * 2; d.position.set((i < 12 ? 1.5 : -1.5) + Math.cos(a) * 0.64, Math.sin(a) * 0.64, 6.25); d.rotation.set(0, -0.26 + this.power * 0.4, a); d.updateMatrix(); this.petals.setMatrixAt(i, d.matrix); } this.petals.instanceMatrix.needsUpdate = true; }
    for (const { m, k } of this.flames) { const u = (m.material as THREE.ShaderMaterial).uniforms; m.visible = this.power > 0.02; m.scale.z = Math.max(0.01, (0.6 + this.power * 7.4) * k * (1 + Math.sin(this.t * 57 + k * 9) * 0.07)); u.p!.value = this.power; u.t!.value = this.t; }
  }
}

/** Visible parts for each upgrade level, to be added to the jet. */
function fitHalcyon(g: Gear) {
  const k = new Kit(), dark = std(0x1a2026, 0.75, 0.4), copper = std(0xc8703a, 0.9, 0.28), steel = std(0x9fb2b6, 0.85, 0.3), teal = std(0x0b6f78, 0.6, 0.28), cy = glow(0x5cf0ff, 1.7), amber = glow(0xffa040, 1.8);
  for (let i = 0; i < g.guns; i++) { const x = 1.02 + i * 0.24, y = -0.56 + (i % 2) * 0.14; k.pair(steel, cyl(0.1, 0.12, 3.6 - i * 0.5), [x, y, -5.2 + i * 0.7], [Math.PI / 2, 0, 0]).pair(copper, tor(0.14, 0.05, 16), [x, y, -6.8 + i * 0.9]); }
  for (let i = 0; i < g.racks; i++) { const x = 5 + i * 0.95, z = -0.4 - i * 0.55; k.pair(dark, box(0.12, 0.5, 1.5), [x, -0.2, z]).pair(steel, cyl(0.2, 0.2, 2.7, 14), [x, -0.55, z], [Math.PI / 2, 0, 0]).pair(g.warheads ? amber : copper, cone(0.2, 0.3 + g.warheads * 0.2), [x, -0.55, z - 1.5 - g.warheads * 0.1], [-Math.PI / 2, 0, 0]); }
  if (!g.racks) for (let i = 0; i < g.warheads; i++) k.pair(amber, cone(0.13, 0.7), [5 + i * 0.6, -0.15, -2.1 - i * 0.3], [-Math.PI / 2, 0, 0]);
  for (let i = 0; i < g.pulse; i++) k.add(cy, tor(0.68 + i * 0.15, 0.028, 40), [0, 0.86, 5.95 - i * 0.28]);
  for (let i = 0; i < g.hull; i++) k.pair(i === 2 ? copper : teal, box(0.1, 0.8 - i * 0.12, 1.5), [1.5, 0.79 - i * 0.05, 4.2 - i * 1.7], [0, 0, 1.57]);
  for (let i = 0; i < g.shield; i++) k.pair(cy, sph(0.1, 14, 10), [4.2 + i * 2, 0.2 + i * 0.07, -0.6 - i * 0.95]).pair(dark, tor(0.15, 0.04, 18), [4.2 + i * 2, 0.15 + i * 0.07, -0.6 - i * 0.95], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < g.cycler; i++) k.pair(copper, tor(0.76, 0.045, 32), [1.5, 0, 6.1 - i * 0.22]);
  for (let i = 0; i < g.frame; i++) k.add(steel, box(0.24, 0.16, 1.5), [0, -0.76 - (i === 1 ? 0.1 : 0), 3.4 - i * 2.6]);
  return k.build();
}
