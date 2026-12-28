import * as THREE from "three";
import { Kit, box, cone, cyl, glow, loft, makeHero, plate, sph, std, tor } from "../../v1/src/models";
import { clamp, damp } from "../../v1/src/engine";
import type { Pose } from "../../v1/src/jet";

type P2 = [number, number]; type P3 = [number, number, number];
const HP = Math.PI / 2;

/** Satin armour paint with panel seams and light wear, worked out from the model's own coordinates. */
export function armour(color: number, metalness = 0.15, roughness = 0.55) {
  const m = new THREE.MeshPhysicalMaterial({ color, metalness, roughness, clearcoat: 0.12, clearcoatRoughness: 0.55, specularIntensity: 0.55, envMapIntensity: 0.55 });
  m.customProgramCacheKey = () => "perceptron-armour";
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 jP,jN;").replace("#include <begin_vertex>", "#include <begin_vertex>\njP=position; jN=normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 jP,jN; float jS; float jh(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
      { vec2 q=vec2(abs(jN.y)>.6?abs(jP.x):jP.y+7.3,jP.z); float row=floor(q.y/1.5); vec2 c=vec2((q.x+jh(vec2(row,3.))*2.)/1.7,q.y/1.5),f=fract(c),e=min(f,1.-f)*vec2(1.7,1.5),aa=fwidth(q)+1e-4;
        float far=1.-smoothstep(.03,.14,max(aa.x,aa.y)); vec2 ln=1.-smoothstep(vec2(.012),vec2(.012)+aa*1.3,e); jS=max(ln.x*step(.45,jh(vec2(row,floor(c.x+.5)))),ln.y)*far;
        diffuseColor.rgb*=.9+.2*jh(floor(c)); diffuseColor.rgb*=1.-jS*.6; }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+jS*.3,.05,1.);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*.1; // keeps the shape readable when backlit");
  };
  return m;
}
/** Exhaust plume with shock diamonds. */
export const plume = (core: boolean) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { p: { value: 0.4 }, t: { value: 0 } },
  vertexShader: "varying float z; varying vec3 n,v; void main(){ z=position.z; vec4 m=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-m.xyz); gl_Position=projectionMatrix*m; }",
  fragmentShader: `varying float z; varying vec3 n,v; uniform float p,t; void main(){ float f=abs(dot(normalize(n),v)),a=pow(1.-z,${core ? "1.3" : "2."}); a*=.74+.26*sin(z*${core ? "24." : "14."}-t*9.); vec3 c=mix(vec3(.03,.22,1.),vec3(.3,.9,1.6),pow(1.-z,3.)); gl_FragColor=vec4(c*a*(.25+.75*f)*(.4+p*.7)*${core ? "1.1" : ".55"},1.); }` });

// ---------------------------------------------------------------- shaping helpers
export const flat = (g: THREE.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; q.computeVertexNormals(); return q; };
export const at = (g: THREE.BufferGeometry, p: P3, r: P3 = [0, 0, 0], s: P3 = [1, 1, 1]) => (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s)));
/** True mirror image across x = 0, with the winding put right. */
export function flip(g: THREE.BufferGeometry) {
  const q = g.index ? g.toNonIndexed() : g.clone(); for (const n of ["position", "normal"]) { const a = q.attributes[n]!; for (let i = 0; i < a.count; i += 3) { const v = [0, 2, 1].map(k => [-a.getX(i + k), a.getY(i + k), a.getZ(i + k)]); v.forEach((c, k) => a.setXYZ(i + k, c[0]!, c[1]!, c[2]!)); } } return q;
}
/** Faceted hull. Stations are [z, halfWidth, top, chine, bottom]; paint(segment, strip) colours each facet band. */
export function hull(k: Kit, S: [number, number, number, number, number][], paint: (seg: number, strip: number) => THREE.Material) {
  const ring = ([z, w, t, c, b]: [number, number, number, number, number]) => ([[0, t], [w * 0.36, t], [w * 0.74, t * 0.66 + c * 0.34], [w, c], [w * 0.8, c * 0.35 + b * 0.65], [w * 0.4, b], [0, b]] as P2[]).map(([x, y]) => new THREE.Vector3(x, y, z));
  for (let i = 0; i < S.length - 1; i++) { const a = ring(S[i]!), b = ring(S[i + 1]!); for (let j = 0; j < a.length - 1; j++) { const P = [a[j]!, b[j]!, b[j + 1]!, a[j]!, b[j + 1]!, a[j + 1]!], g = new THREE.BufferGeometry().setFromPoints(P); g.computeVertexNormals(); k.add(paint(i, j), g).add(paint(i, j), flip(g)); } }
}
export const lathe = (p: P2[], n = 40) => new THREE.LatheGeometry(p.map(([r, z]) => new THREE.Vector2(r, z)), n).rotateX(HP);
/** A white marking on a see-through sheet, always reading the right way round. */
export function decal(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas"); c.width = Math.round(w * 160); c.height = Math.round(h * 160); const g = c.getContext("2d")!; g.scale(160, 160); g.fillStyle = "#f4f5f7"; draw(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.05, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.12, color: 0xb9bcc2, envMapIntensity: 0.3 })); return m;
}
/** The crew's crest: a horned dragon, drawn here from scratch, with the character for "dragon". */
export function crest(g: CanvasRenderingContext2D) {
  g.save(); g.scale(0.0118, 0.0118); g.translate(4, 0); g.beginPath(); g.moveTo(8, 72); g.quadraticCurveTo(22, 56, 44, 50); g.lineTo(58, 34); g.quadraticCurveTo(74, 14, 112, 4); g.quadraticCurveTo(92, 20, 88, 34); g.quadraticCurveTo(112, 20, 144, 22); g.quadraticCurveTo(118, 34, 108, 48); g.quadraticCurveTo(132, 44, 158, 56); g.quadraticCurveTo(134, 60, 124, 70); g.quadraticCurveTo(146, 76, 162, 98); g.quadraticCurveTo(142, 92, 130, 94); g.quadraticCurveTo(146, 114, 146, 140); g.quadraticCurveTo(136, 124, 126, 120);
  g.quadraticCurveTo(128, 162, 84, 180); g.quadraticCurveTo(54, 190, 26, 174); g.quadraticCurveTo(62, 176, 80, 156); g.quadraticCurveTo(102, 132, 82, 108); g.quadraticCurveTo(72, 98, 56, 100); g.lineTo(44, 114); g.lineTo(26, 116); g.lineTo(38, 98); g.lineTo(52, 88); g.lineTo(30, 86); g.lineTo(22, 94); g.lineTo(18, 82); g.closePath(); g.fill();
  g.globalCompositeOperation = "destination-out"; g.beginPath(); g.moveTo(50, 66); g.lineTo(72, 56); g.lineTo(66, 68); g.closePath(); g.fill(); g.restore();
  g.font = "700 0.95px 'Hiragino Mincho ProN','Yu Mincho','Noto Serif CJK JP','MS Mincho',serif"; g.textBaseline = "middle"; g.fillText("竜", 1.95, 1.6);
}

/** Perceptron: three jet engines in line at the tail, twin raked side intakes, four fold-out space engines, curved swept fins and a two-seat bubble canopy. Faces -z. */
export class Perceptron {
  obj = new THREE.Group(); heat = 0; private heads: THREE.Object3D[] = []; recoil = [0, 0];
  private flames: { m: THREE.Mesh; k: number }[] = []; private lifts: { m: THREE.Mesh; k: number }[] = []; private flaps: THREE.Group[] = []; private tails: THREE.Group[] = []; private brakes: THREE.Group[] = []; private legs: THREE.Group[] = []; private guns: THREE.Group[] = []; private pods: { g: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; f: THREE.Mesh[] }[] = [];
  private jetMat = new THREE.ShaderMaterial({ uniforms: { p: { value: 0.3 }, t: { value: 0 } }, vertexShader: "varying vec2 q; void main(){ q=position.xy/.88; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: "varying vec2 q; uniform float p,t; void main(){ float r=length(q),a=atan(q.y,q.x),v=.62+.38*smoothstep(-.2,.5,sin(a*16.)); vec3 c=vec3(.01,.1,.55)*mix(v,1.,smoothstep(.55,.2,r))*(1.2+p); c+=vec3(.1,.55,1.9)*exp(-r*r*7.)*(1.+p*1.4)*(.95+.05*sin(t*40.)); c+=vec3(1.4,1.7,2.)*exp(-r*r*38.)*(.7+p*1.6); c+=vec3(.05,.4,1.4)*smoothstep(.06,.0,abs(r-.72)); c*=1.-.6*smoothstep(.86,1.,r); gl_FragColor=vec4(c,1.); }" }); private gunMat = std(0x6a6f78, 0.9, 0.3, { emissive: 0xff4a10, emissiveIntensity: 0 }); private power = 0.3; private air = 0; private sx = 0; private sy = 0; private t = 0;

  /** `extra` hangs a second pair of missiles under each wing. */
  constructor(extra = false) {
    const black = armour(0x1b1d23), coal = armour(0x33363d, 0.3, 0.52), grey = armour(0x747982, 0.35, 0.48), red = armour(0xc40d18, 0.08, 0.42), gold = armour(0xf2aa00, 0.2, 0.4), dark = std(0x0b0d10, 0.6, 0.55), steel = std(0x9aa1ab, 0.95, 0.28), rubber = std(0x131417, 0, 0.88), blade = std(0x3d6fa8, 0.8, 0.35, { emissive: 0x0b4fd0, emissiveIntensity: 0.9 }), core = glow(0x7cc8ff, 3), blue = glow(0x2a92ff, 2.4), soft = glow(0x0f55ff, 1.5);
    const put = (g: THREE.Object3D, x = 0, y = 0, z = 0) => { g.position.set(x, y, z); this.obj.add(g); return g as THREE.Group; };

    // ---- fuselage: black spine, red shoulders, grey belly, red needle nose
    const f = new Kit(); hull(f, [[-14.2, 0.02, -0.6, -0.62, -0.64], [-12.4, 0.4, -0.3, -0.58, -0.84], [-10.4, 0.86, 0.12, -0.46, -1.02], [-8, 1.22, 0.62, -0.3, -1.12], [-5, 1.5, 0.98, -0.2, -1.16], [-2.6, 1.62, 1.42, -0.16, -1.14], [1.4, 1.6, 1.5, -0.1, -1.04], [5, 1.44, 1.16, 0, -0.82], [7.2, 0.9, 0.7, 0.05, -0.5]], (i, j) => i === 0 ? red : j <= 1 ? (i === 1 ? coal : i === 2 && j === 1 ? red : i < 5 && j === 1 ? red : i === 6 && j === 0 ? coal : black) : j === 2 ? (i === 2 ? red : i >= 5 ? coal : black) : j === 3 ? (i < 4 ? coal : black) : grey);
    const both = (k: Kit, m: THREE.Material, g: THREE.BufferGeometry) => k.add(m, g).add(m, flip(g));
    both(f, blue, at(box(0.05, 0.1, 1.5), [0.79, -0.66, -10.5], [-0.05, -0.17, 0])); both(f, blue, at(box(0.05, 0.1, 0.6), [1.46, 0.06, -5.35], [0.02, -0.08, 0.3]));
    f.add(dark, box(0.7, 0.1, 3.4), [0, 1.5, 0.2]); for (let i = 0; i < 6; i++) f.add(grey, box(0.62, 0.06, 0.14), [0, 1.57, -1.1 + i * 0.5], [0.5, 0, 0]); f.add(grey, box(0.5, 0.12, 3.2), [0, -1.16, -4]).add(dark, box(0.34, 0.1, 5), [0, -1.1, 1.4]);
    both(f, red, at(flat(plate([[0, 0], [0.9, 1.5], [1.15, 2.4], [0, 2]], 0.08)), [0.45, -0.95, -8.6], [0, 0, -1.05])); both(f, coal, at(flat(plate([[0, 0.1], [0.62, 1.1], [0.62, 2.2], [0, 1.95]], 0.13)), [0.45, -0.95, -8.6], [0, 0, -1.05])); // chin fins
    put(f.build());

    // ---- cockpit: tandem seats, lit instruments, crew, blue glass
    const c = new Kit(); c.add(dark, loft([[-9.4, 0.3, 0.2, 0.3], [-8, 0.56, 0.36, 0.58], [-5.4, 0.62, 0.4, 0.92], [-3.2, 0.5, 0.34, 1.24]], 24)).add(blue, box(0.5, 0.2, 0.03), [0, 0.96, -8.75], [-0.45, 0, 0]).add(blue, box(0.46, 0.2, 0.03), [0, 1.3, -6.35], [-0.45, 0, 0]); for (const [z, y] of [[-7.25, 1.0], [-4.75, 1.3]] as const) c.add(rubber, box(0.52, 0.82, 0.14), [0, y + 0.1, z], [0.16, 0, 0]).pair(red, box(0.09, 0.78, 0.18), [0.27, y + 0.1, z], [0.16, 0, 0]);
    put(c.build()); for (const [w, z, y] of [["pim", -7.7, 0.98], ["brannock", -5.2, 1.26]] as const) { const h = makeHero(w).head; h.removeFromParent(); h.scale.setScalar(0.52); h.traverse(o => { o.castShadow = false; }); put(h, 0, y, z); this.heads.push(h); }
    const G: [number, number, number, number, number?][] = [[-10.5, 0.05, 0.04, 0.14], [-9.5, 0.4, 0.42, 0.3], [-8.2, 0.68, 0.84, 0.56], [-6.6, 0.8, 1.06, 0.84], [-5, 0.8, 1.04, 1.06], [-3.6, 0.62, 0.74, 1.26], [-2.2, 0.3, 0.26, 1.42]], arc = (z: number, d: number) => { let i = 0; while (i < G.length - 2 && G[i + 1]![0] < z) i++; const a = G[i]!, b = G[i + 1]!, u = (z - a[0]) / (b[0] - a[0]), q = (j: 1 | 2 | 3) => a[j] + (b[j] - a[j]) * u; return [[z - d, q(1) + 0.03, q(2) + 0.03, q(3)], [z + d, q(1) + 0.03, q(2) + 0.03, q(3)]] as [number, number, number, number][]; };
    const fr = new Kit(); for (const [z, d] of [[-9.5, 0.05], [-6.35, 0.13], [-3.5, 0.12]] as const) fr.add(black, loft(arc(z, d), 40)); put(fr.build()); const pane = new THREE.Mesh(loft(G, 40), new THREE.MeshPhysicalMaterial({ color: 0x1d5fa8, metalness: 0.25, roughness: 0.06, transparent: true, opacity: 0.38, envMapIntensity: 2.4, clearcoat: 1, clearcoatRoughness: 0.04, depthWrite: false })); this.obj.add(pane);

    // ---- shoulders, vents and the step pads beside the cockpit
    const b = new Kit(), rib = (z: number) => both(b, grey, at(box(0.06, 0.62, 0.1), [2.26, 0.1, z], [0, 0.2, 0]));
    both(b, black, at(flat(plate([[0.9, -3.6], [1.8, -2.7], [1.95, -1.3], [3.3, -1.1], [3.5, 4.6], [2.2, 5.8], [0.8, 5.8]], 0.95)), [0, 0.12, 0])); both(b, coal, at(flat(plate([[1.1, -2.6], [1.95, -1.9], [2.4, 3.6], [1.2, 4.6]], 0.3)), [0, 0.86, 0])); both(b, gold, at(box(0.62, 0.06, 0.16), [1.9, 1.08, -0.6], [0, 0.35, 0])); both(b, gold, at(box(0.62, 0.06, 0.16), [1.95, 1.08, -0.1], [0, 0.35, 0]));
    both(b, coal, at(box(1.1, 1.1, 2.6), [1.72, 0.1, -3.9], [0, 0.2, 0])); both(b, dark, at(box(0.1, 0.72, 1.7), [2.24, 0.1, -4.1], [0, 0.2, 0])); for (let i = 0; i < 6; i++) rib(-4.8 + i * 0.28); both(b, gold, at(box(0.1, 0.8, 0.18), [2.45, 0.1, -3], [0, 0.2, 0]));
    both(b, grey, at(flat(plate([[0.8, -8.2], [2.3, -6.7], [2.75, -4.6], [1.2, -4.4]], 0.2)), [0, -0.55, 0])); both(b, gold, at(box(0.1, 0.16, 2.1), [2.62, -0.56, -5.66], [0, 0.21, 0])); for (let i = 0; i < 3; i++) both(b, dark, at(box(0.7, 0.08, 0.2), [1.85, -0.42, -6.5 + i * 0.5], [0, 0.3, 0])); both(b, red, at(flat(plate([[1.3, -4.5], [2.75, -4.6], [2.5, -3.5], [1.6, -3.3]], 0.16)), [0, -0.62, 0]));
    put(b.build());

    // ---- one engine each side, fed by a raked scoop: red lid, gold lip and gold guide vanes
    const goldIn = armour(0xe0a21a, 0.35, 0.38); goldIn.side = THREE.DoubleSide; const redIn = armour(0xc40d18, 0.08, 0.42); redIn.side = THREE.DoubleSide; const duct = std(0x07080a, 0.4, 0.8, { side: THREE.DoubleSide });
    for (const s of [1, -1]) {
      const n = new Kit(), R = (p: P2[], m: THREE.Material, q = 18) => n.add(m, flat(lathe(p, q)));
      R([[1.6, -0.1], [1.62, 0.9], [1.58, 1]], black); R([[1.52, 0.94], [1.52, 1.9]], grey); R([[1.58, 1.84], [1.5, 3.2], [1.2, 4.6]], black); R([[1.2, 4.55], [0.95, 5.4], [0.3, 5.5]], coal);
      // Eight-sided sections, top edge first. The mouth leans forward at the top.
      const sect = (w: number, t: number, b: number, c: number, zt: number, zb: number) => ([[-w + c, t], [w - c, t], [w, t - c], [w, b + c], [w - c, b], [-w + c, b], [-w, b + c], [-w, t - c]] as P2[]).map(([x, y]) => new THREE.Vector3(x, y, zt + (zb - zt) * (t - y) / (t - b)));
      const skin = (a: THREE.Vector3[], b: THREE.Vector3[], paint: (side: number) => THREE.Material) => { for (let i = 0; i < 8; i++) { const k = (i + 1) % 8, P = [a[i]!, a[k]!, b[k]!, a[i]!, b[k]!, b[i]!], N = new THREE.Vector3().crossVectors(P[1]!.clone().sub(P[0]!), P[2]!.clone().sub(P[0]!)), mid = a[i]!.clone().add(a[k]!).setZ(0); if (N.dot(mid) < 0) P.reverse(); const g = new THREE.BufferGeometry().setFromPoints(P); g.computeVertexNormals(); n.add(paint(i), g); } };
      const lip = sect(1.5, 1.08, -1.12, 0.22, -3.75, -2.35), brow = sect(1.6, 1.24, -1.36, 0.3, -2.05, -1.25), waist = sect(1.62, 1.5, -1.5, 0.55, -0.5, -0.5), tail = sect(1.6, 1.58, -1.58, 0.92, 0.5, 0.5), rim = sect(1.4, 0.98, -1.03, 0.18, -3.68, -2.35), throat = sect(1.36, 1, -1.1, 0.2, -0.7, -0.7);
      skin(lip, brow, i => i === 0 || i === 1 || i === 7 ? red : i >= 3 && i <= 5 ? gold : black); skin(brow, waist, i => i === 4 ? gold : i === 0 ? coal : black); skin(waist, tail, i => i === 0 || i === 4 ? black : coal); skin(lip, rim, i => i === 0 || i === 1 || i === 7 ? redIn : goldIn); skin(rim, throat, i => i >= 3 && i <= 5 ? goldIn : duct); n.add(duct, box(2.8, 2.2, 0.05), [0, -0.05, -0.75]);
      // raised red panel set in a dark groove on the lid, a slit in the chin, louvres on the flank
      const pad = (w: number, l: number, r: number, t: number) => flat(plate([[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([x, z, q]) => [0, 1, 2, 3, 4].map(i => { const a = (q! + i / 4) * HP; return [x! * (w - r) + Math.cos(a) * r, z! * (l - r) + Math.sin(a) * r] as P2; })), t)); n.add(dark, pad(0.98, 0.54, 0.24, 0.04), [0, 1.175, -2.82], [-0.094, 0, 0]).add(red, pad(0.88, 0.44, 0.18, 0.08), [0, 1.18, -2.82], [-0.094, 0, 0]).add(dark, box(0.7, 0.05, 0.12), [0, -1.27, -1.7], [0.2, 0, 0]); for (let i = 0; i < 4; i++) n.add(dark, box(0.06, 0.62, 0.08), [s * 1.53, 0.3, 2.05 + i * 0.26], [0.5, 0, 0]);
      // guide vanes: curved gold blades from the lid down to the chin
      for (const x of [-0.93, -0.31, 0.31, 0.93]) n.add(goldIn, plate([[1.02, -3.42], [0.5, -2.95], [-0.1, -2.6], [-0.65, -2.36], [-1.1, -2.22], [-1.1, -1.1], [1.02, -1.1]], 0.09), [x, 0, 0], [0, 0, HP]);
      n.add(blue, box(0.05, 0.12, 0.8), [s * 1.6, -0.25, 2.3]); put(n.build(), s * 3.55, 0.1, -0.7);
    }

    // ---- drooped main wings: black, red-edged and red-tipped, with blue running lights
    for (const s of [1, -1]) {
      const w = new Kit(), side = (g: THREE.BufferGeometry) => s > 0 ? g : flip(g), lean = Math.atan2(4.6, 5.4), W = (m: THREE.Material, p: P2[], t: number, y = 0) => w.add(m, side(at(flat(plate(p, t)), [0, y, 0])));
      W(black, [[0.45, -1.12], [5.4, 3.1], [6.2, 4.6], [4.2, 5], [0, 4.6], [0, -0.3], [0.45, -0.3]], 0.26); W(grey, [[0.1, -0.5], [1.9, 1.05], [1.9, 3.2], [0.1, 3.4]], 0.34); W(coal, [[2.1, 1.35], [3.9, 2.85], [3.7, 4.3], [2.1, 4.2]], 0.32);
      W(red, [[0.58, -1.43], [4.2, 1.66], [4.2, 2.5], [0.58, -0.53]], 0.36); W(red, [[4.3, 1.8], [5.7, 2.95], [7, 5.3], [4.5, 4.6]], 0.34); W(red, [[0.6, 4.1], [4.4, 4.55], [4.4, 4.95], [0.6, 4.6]], 0.3);
      for (const [x, z, l] of [[1.5, -0.62, 1.2], [3.2, 0.83, 1.2]] as const) w.add(blue, side(at(box(l, 0.12, 0.1), [x, 0, z - 0.16], [0, -lean, 0]))); w.add(blue, side(at(box(0.9, 0.1, 0.1), [3, 0.21, 2.2], [0, -lean, 0])));
      for (const x of extra ? [1.3, 2.4, 3.5, 4.5] : [1.7, 3.2]) { const z = x * 0.85 + 0.6; w.add(dark, side(at(box(0.12, 0.42, 1.3), [x, -0.32, z]))).add(steel, side(at(cyl(0.18, 0.18, 2.5, 14), [x, -0.62, z], [HP, 0, 0]))).add(x > 3 ? gold : red, side(at(cone(0.18, 0.5, 14), [x, -0.62, z - 1.5], [-HP, 0, 0]))).add(red, side(at(box(0.62, 0.04, 0.4), [x, -0.62, z + 1.05]))).add(red, side(at(box(0.04, 0.62, 0.4), [x, -0.62, z + 1.05]))); }
      const g = w.build(); g.rotation.z = -s * 0.17; put(g, s * 4.7, 0, -0.5);
      const fl = new Kit().add(coal, side(at(flat(plate([[0, 0], [2.4, 0.2], [2.3, 0.85], [0, 0.75]], 0.12)), [0, 0, 0]))).build(); fl.position.set(s * 1.1, 0, 4.72); g.add(fl); this.flaps.push(fl);
    }
    // ---- rear stabilisers
    for (const s of [1, -1]) { const w = new Kit(), side = (g: THREE.BufferGeometry) => s > 0 ? g : flip(g), W = (m: THREE.Material, p: P2[], t: number) => w.add(m, side(flat(plate(p, t)))); W(black, [[0, -1.4], [3.6, 1], [3.7, 2], [0, 1.6]], 0.18); W(red, [[0.4, -1.3], [3.6, 0.85], [3.6, 1.35], [0.4, -0.7]], 0.25); W(red, [[3.2, 0.7], [4.5, 1.8], [4.6, 2.7], [3.2, 2]], 0.24); w.add(blue, side(at(box(0.8, 0.12, 0.08), [2.4, 0, -0.14], [0, -0.6, 0]))); const g = w.build(); g.rotation.z = s * 0.05; put(g, s * 3.42, 0.3, 5.2); this.tails.push(g); }
    // ---- splayed fins: thin curved blades swept back to a point, with a blue strip down the trailing edge
    const curve = (p: P2[], n: number) => new THREE.CatmullRomCurve3(p.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal").getPoints(n).map(v => [v.x, v.z] as P2), ink = std(0x07080a, 0, 0.62, { envMapIntensity: 0.4 }), royal = std(0x1c2cc0, 0.2, 0.45, { emissive: 0x1a2cff, emissiveIntensity: 0.55 });
    const LE = curve([[-0.3, 0.1], [1.56, 1], [3.26, 2.2], [4.39, 3.26], [5.2, 4.55], [5.68, 5.68], [5.92, 6.7]], 30), TE = curve([[5.92, 6.7], [5.22, 6.08], [3.58, 5.2], [2.05, 4.55], [0.97, 4.18], [-0.3, 4.05]], 20), OUT = curve([[5.2, 6.02], [3.58, 5.16], [2.05, 4.51], [0.99, 4.15]], 16), IN = curve([[1.02, 3.76], [2.37, 4.18], [3.98, 4.9], [5.16, 5.62]], 16);
    for (const s of [1, -1]) {
      const w = new Kit(), side = (g: THREE.BufferGeometry) => s > 0 ? g : flip(g), line = (m: THREE.Material, p: P2[], t: number, h: number) => { for (let i = 0; i < p.length - 1; i++) { const [x, z] = p[i]!, [X, Z] = p[i + 1]!, l = Math.hypot(X - x, Z - z); w.add(m, side(at(box(l + t * 0.5, h, t), [(x + X) / 2, 0, (z + Z) / 2], [0, -Math.atan2(Z - z, X - x), 0]))); } };
      w.add(ink, side(flat(plate([...LE, ...TE.slice(1)], 0.16)))).add(royal, side(flat(plate([...OUT, ...IN], 0.21)))); line(steel, LE, 0.33, 0.1); line(grey, TE, 0.31, 0.1); line(steel, [[3.3, 4.42], [3.18, 3.45], [1.3, 2.5]], 0.03, 0.33); w.add(coal, side(flat(plate([[-0.3, 0.3], [0.35, 0.75], [0.3, 4], [-0.3, 4.3]], 0.34))));
      const g = w.build(); g.rotation.z = s * 1.08; put(g, s * 1.95, 0.85, 0.7);
    }

    // ---- engine deck: a broad, flat tail that carries the three engines side by side
    { const n = new Kit(); hull(n, [[1.2, 1.5, 1.2, 0.1, -0.8], [3.4, 3, 1.16, 0.12, -0.86], [5.2, 3.5, 1.1, 0.12, -0.84], [6.3, 3.4, 0.98, 0.12, -0.74], [6.5, 0.1, 0.2, 0.12, 0.04]], (z, j) => z === 3 ? dark : j === 0 ? coal : j <= 2 ? (z === 2 ? red : black) : j === 3 ? black : grey);
      for (const x of [1.21, -1.21]) n.add(gold, box(0.1, 0.12, 2.2), [x, 1.16, 4.4]).add(blue, box(0.06, 0.1, 0.9), [x, 1.12, 5.95]); put(n.build()); }

    // ---- four space engines, two above and two below, folded away inside the hull
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      const n = new Kit(), R = (p: P2[], m: THREE.Material, q = 16) => n.add(m, flat(lathe(p, q))), to = new THREE.Vector3(sx * 1.85, sy > 0 ? 2.95 : -2.05, 3.2), from = new THREE.Vector3(sx * 0.7, sy > 0 ? 1.1 : -0.3, 3), arm = new THREE.Vector3(sx * 0.9, sy > 0 ? 1.2 : -0.6, 3.2).sub(to), L = arm.length();
      R([[0.02, -2.5], [0.3, -2], [0.46, -1.3]], red); R([[0.46, -1.35], [0.52, -0.6], [0.52, 0.9]], black); R([[0.56, 0.2], [0.56, 0.75], [0.5, 0.85]], red); R([[0.5, 0.9], [0.3, 1.35]], steel); n.add(gold, lathe([[0.3, 1.3], [0.42, 1.6], [0.58, 2.1], [0.66, 2.55], [0.62, 2.55], [0.36, 1.5]], 32)).add(core, new THREE.CircleGeometry(0.34, 24), [0, 0, 1.55]).add(blue, tor(0.54, 0.035, 32), [0, 0, -0.55]).add(blue, box(0.04, 0.1, 1.1), [sx * 0.53, 0, -0.1]).add(steel, box(0.16, L, 1.1), [arm.x / 2, arm.y / 2, 0], [0, 0, Math.atan2(-arm.x, arm.y)]).add(gold, box(0.2, L * 0.5, 0.16), [arm.x * 0.6, arm.y * 0.6, -0.5], [0, 0, Math.atan2(-arm.x, arm.y)]);
      const g = new THREE.Group(), f: THREE.Mesh[] = []; g.add(n.build()); for (const c of [false, true]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.02, c ? 0.3 : 0.58, 1, 22, 10, true).rotateX(HP).translate(0, 0, 0.5), plume(c)); p.position.z = 2.4; g.add(p); f.push(p); } g.visible = false; put(new THREE.Group()).add(g); this.pods.push({ g, from, to, f });
    }

    // ---- three exhausts in one line at the tail
    const TAIL = [[2.42, 0.12], [0, 0.12], [-2.42, 0.12]] as const, e = new Kit(); for (const [x, y] of TAIL) { const T = (m: THREE.Material, p: P2[], q = 20) => e.add(m, at(flat(lathe(p, q)), [x, y, 0])); T(coal, [[0.9, 3.8], [1.12, 5], [1.16, 6]]); T(red, [[1.2, 5.9], [1.2, 6.6], [1.14, 6.7]]); T(black, [[1.12, 6.6], [1.02, 7.7], [0.92, 7.75], [0.86, 6.6]], 28); e.add(gold, at(box(0.5, 0.08, 0.5), [x, y + 1.16, 5.5])).add(blue, tor(0.9, 0.04, 36), [x, y, 7.6]); } put(e.build());
    for (const [x, y] of TAIL) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.88, 32), this.jetMat); put(m, x, y, 7.05); for (const core of [false, true]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.02, core ? 0.42 : 0.84, 1, 26, 10, true).rotateX(HP).translate(0, 0, 0.5), plume(core)); put(p, x, y, 7.3); this.flames.push({ m: p, k: core ? 0.62 : 1 }); } }

    // ---- lift jets: they point straight down for hovering
    for (const [x, y, z] of [[3.55, -1.45, 0.4], [-3.55, -1.45, 0.4], [0, -0.95, -4.4]] as const) for (const core of [false, true]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.02, core ? 0.4 : 0.8, 1, 22, 8, true).rotateX(HP).translate(0, 0, 0.5), plume(core)); p.rotation.x = HP; p.visible = false; put(p, x, y, z); this.lifts.push({ m: p, k: core ? 0.6 : 1 }); }

    // ---- guns, air brakes and landing gear
    for (const s of [1, -1]) { put(new Kit().add(this.gunMat, cyl(0.075, 0.09, 2.6, 14), [0, 0, 0], [HP, 0, 0]).add(this.gunMat, cyl(0.13, 0.13, 0.4, 14), [0, 0, -1.2], [HP, 0, 0]).build(), s * 1.05, -0.86, -8.4); this.guns.push(this.obj.children[this.obj.children.length - 1] as THREE.Group); this.brakes.push(put(new Kit().add(red, flat(plate([[-0.32, 0], [0.32, 0], [0.24, 1.4], [-0.24, 1.4]], 0.05))).build(), s * 0.85, 1.42, 1.6)); }
    const leg = (x: number, y: number, z: number, len: number, r: number, twin: boolean) => { const l = new Kit().add(steel, cyl(0.1, 0.13, len, 14), [0, -len / 2, 0]).add(coal, cyl(0.17, 0.19, len * 0.5, 14), [0, -len * 0.22, 0]).add(steel, cyl(0.05, 0.05, len * 0.8, 10), [0, -len * 0.4, 0.28], [0.55, 0, 0]); for (const o of twin ? [-0.22, 0.22] : [0]) l.add(rubber, new THREE.TorusGeometry(r * 0.72, r * 0.28, 12, 28), [o, -len, 0], [0, HP, 0]).add(gold, cyl(r * 0.5, r * 0.5, 0.16, 20), [o, -len, 0], [0, 0, HP]); this.legs.push(put(l.build(), x, y, z)); };
    leg(0, -0.9, -6.4, 1.5, 0.42, true); leg(3.4, -1, 1.2, 1.35, 0.52, false); leg(-3.4, -1, 1.2, 1.35, 0.52, false);
    // ---- her name down both flanks
    for (const s of [1, -1]) { const d = decal(3.2, 0.46, g => { g.font = "italic 800 0.42px 'Avenir Next Condensed','Arial Narrow',Arial,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("PERCEPTRON", 1.6, 0.25, 3.1); }); const A = new THREE.Vector3(1.22 * 0.74, 0.62 * 0.66 - 0.3 * 0.34, -8), B = new THREE.Vector3(1.22, -0.3, -8), C = new THREE.Vector3(1.5, -0.2, -5), n = new THREE.Vector3().crossVectors(C.clone().sub(B), A.clone().sub(B)).normalize(); if (n.x < 0) n.negate(); const m = new THREE.Vector3(1.21, 0.1, -7.35); m.addScaledVector(n, B.clone().sub(m).dot(n) + 0.03); const along = C.clone().sub(B).normalize(); if (s < 0) { n.x *= -1; m.x *= -1; along.x *= -1; } const right = s > 0 ? along.negate() : along; d.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, new THREE.Vector3().crossVectors(n, right), n)); put(d, m.x, m.y, m.z); }
    this.animate(0, { power: 0, pitch: 0, roll: 0, brake: false, gear: 0 });
  }
  /** Downward thrust, 0 to 1. */
  lift(v: number) { for (const { m, k } of this.lifts) { const u = (m.material as THREE.ShaderMaterial).uniforms; m.visible = v > 0.03; m.scale.z = Math.max(0.01, v * 5.5 * k * (1 + Math.sin(this.t * 61 + k * 7) * 0.08)); u.p!.value = v; u.t!.value = this.t; } }
  /** Space engines: how far out they are, 0 to 1, and how hard they burn. */
  space(out: number, power: number) {
    const e = out * out * (3 - 2 * out); for (const p of this.pods) { p.g.visible = out > 0.02; p.g.position.lerpVectors(p.from, p.to, e); p.g.scale.setScalar(0.35 + 0.65 * Math.min(1, out * 1.6)); p.f.forEach((m, i) => { const u = (m.material as THREE.ShaderMaterial).uniforms; m.visible = out > 0.95 && power > 0.02; m.scale.z = Math.max(0.01, (0.8 + power * 8) * (i ? 0.62 : 1) * (1 + Math.sin(this.t * 63 + i * 5 + p.to.x) * 0.08)); u.p!.value = power * 1.2; u.t!.value = this.t; }); }
  }
  /** Are Talon and Wrecker in their seats? */
  aboard(v: boolean) { for (const h of this.heads) h.visible = v; }
  fire(side: number) { this.recoil[side > 0 ? 0 : 1] = 1; this.heat = Math.min(1, this.heat + 0.035); }
  animate(dt: number, p: Pose) {
    this.t += dt; this.power = damp(this.power, p.power, 5, dt); this.air = damp(this.air, p.brake ? 1 : 0, 7, dt); this.sx = damp(this.sx, p.roll, 12, dt); this.sy = damp(this.sy, p.pitch, 12, dt); this.heat = Math.max(0, this.heat - dt * 0.35);
    this.flaps.forEach((f, i) => { f.rotation.x = clamp(-this.sy * 0.35 + (i ? 1 : -1) * this.sx * 0.42 + this.air * 0.35, -0.6, 0.6); }); this.tails.forEach((c, i) => { c.rotation.x = -this.sy * 0.28 + (i ? 1 : -1) * this.sx * 0.12; }); this.brakes.forEach(b => { b.rotation.x = -this.air * 0.95; });
    this.guns.forEach((g, i) => { this.recoil[i] = Math.max(0, this.recoil[i]! - dt * 14); g.position.z = -8.4 + this.recoil[i]! * 0.4; }); this.gunMat.emissiveIntensity = this.heat * this.heat * 1.6;
    this.legs.forEach((l, i) => { l.visible = p.gear > 0.02; l.rotation.x = (1 - p.gear) * (i ? -1.5 : 1.5); }); this.jetMat.uniforms.p!.value = this.power; this.jetMat.uniforms.t!.value = this.t;
    for (const { m, k } of this.flames) { const u = (m.material as THREE.ShaderMaterial).uniforms; m.visible = this.power > 0.02; m.scale.z = Math.max(0.01, (0.6 + this.power * 7.4) * k * (1 + Math.sin(this.t * 57 + k * 9) * 0.07)); u.p!.value = this.power; u.t!.value = this.t; }
  }
}
