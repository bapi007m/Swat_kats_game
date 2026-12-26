import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { V, rand, clamp } from "./engine";

export interface Mood {
  top: number; hor: number; bot: number; sun: number; sunDir: [number, number, number];
  sunPower: number; hemi: number; stars: number; cloud: number; cloudCol: number; fog: number; night: number; aurora?: number;
}
export const MOODS: Record<string, Mood> = {
  dusk: { top: 0x23285f, hor: 0xf08a55, bot: 0x4a2c4a, sun: 0xffa054, sunDir: [-0.55, 0.2, -0.8], sunPower: 4.2, hemi: 0.5, stars: 0.25, cloud: 0.75, cloudCol: 0xff9a7a, fog: 0.00052, night: 0.75 },
  night: { top: 0x050a20, hor: 0x1f3868, bot: 0x0a1020, sun: 0x9db8ff, sunDir: [0.5, 0.5, -0.7], sunPower: 1.5, hemi: 0.35, stars: 1, cloud: 0.45, cloudCol: 0x2c4676, fog: 0.00062, night: 1.25 },
  storm: { top: 0x10191f, hor: 0x4d6670, bot: 0x121c22, sun: 0xbfd8e0, sunDir: [0.3, 0.45, -0.8], sunPower: 1.7, hemi: 0.75, stars: 0, cloud: 1, cloudCol: 0x4e636c, fog: 0.0008, night: 1 },
  polar: { top: 0x071033, hor: 0x2f6f86, bot: 0x07202c, sun: 0xcfe4ff, sunDir: [-0.45, 0.42, -0.75], sunPower: 2.1, hemi: 0.7, stars: 1, cloud: 0.2, cloudCol: 0x3a6c86, fog: 0.0005, night: 1, aurora: 1 },
  desert: { top: 0x2c6fae, hor: 0xf2c58e, bot: 0x8a5a3c, sun: 0xffe2b0, sunDir: [0.55, 0.52, -0.5], sunPower: 4.4, hemi: 0.55, stars: 0, cloud: 0.35, cloudCol: 0xffe9d2, fog: 0.00045, night: 0 },
  ember: { top: 0x1a1236, hor: 0x9a4a42, bot: 0x1c1018, sun: 0xffa070, sunDir: [0.4, 0.28, -0.85], sunPower: 3.2, hemi: 0.95, stars: 0.6, cloud: 0.9, cloudCol: 0x9a4a4c, fog: 0.00062, night: 1.3 },
};

const SKY = `
uniform vec3 uTop,uHor,uBot,uSunCol,uSunDir,uCloudCol; uniform float uStars,uCloud,uTime,uFlash,uAur;
float vn(vec2 p);
vec3 aurora(vec3 d){
  vec2 p=d.xz/(d.y+.3); float w=vn(p*1.1+uTime*.05)*2.2+p.y*.8+p.x*.35;
  float a=pow(1.-abs(sin(w*1.7)),5.)+.6*pow(1.-abs(sin(w*1.1+2.)),7.);
  float rays=.55+.6*vn(vec2(p.x*9.+w*3.,uTime*.35));
  return mix(vec3(.08,1.,.5),vec3(.55,.18,.95),smoothstep(.12,.6,d.y))*a*rays*smoothstep(.02,.2,d.y)*smoothstep(1.,.45,d.y);
}
vec3 skyBase(vec3 d){
  float h=max(d.y,0.);
  vec3 c=mix(uHor,uTop,pow(clamp(h*1.35,0.,1.),.55));
  c=mix(c,uBot,smoothstep(0.,-.3,d.y));
  float s=max(dot(d,uSunDir),0.);
  c+=uSunCol*(smoothstep(.99935,.9996,s)*14.+pow(s,350.)*1.6+pow(s,40.)*.35+pow(s,6.)*.18);
  if(uAur>0.) c+=aurora(d)*uAur*.9;
  return c+uFlash*vec3(.5,.6,.8)*(.35+h);
}
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
`;
export type SkyU = Record<string, { value: any }>;

export function makeSky(m: Mood): { mesh: THREE.Mesh; u: SkyU } {
  const u: SkyU = {
    uTop: { value: new THREE.Color(m.top) }, uHor: { value: new THREE.Color(m.hor) }, uBot: { value: new THREE.Color(m.bot) },
    uSunCol: { value: new THREE.Color(m.sun) }, uSunDir: { value: V(...m.sunDir).normalize() },
    uCloudCol: { value: new THREE.Color(m.cloudCol) },
    uStars: { value: m.stars }, uCloud: { value: m.cloud }, uTime: { value: 0 }, uFlash: { value: 0 }, uAur: { value: m.aurora ?? 0 },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: u, toneMapped: false,
    vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww; }`,
    fragmentShader: `varying vec3 vD; ${SKY}
      void main(){
        vec3 d=normalize(vD); vec3 c=skyBase(d);
        if(d.y>0.){
          vec2 sp=d.xz/(d.y+.35)*90.; vec2 id=floor(sp); float r=h21(id);
          vec2 o=fract(sp)-.5-(vec2(h21(id+7.),h21(id+3.))-.5)*.6;
          c+=uStars*step(.93,r)*smoothstep(.12,0.,length(o))*(.6+.4*sin(uTime*2.+r*90.))*smoothstep(.05,.4,d.y)*1.6;
          vec2 p=d.xz/(d.y+.12)*1.1+uTime*.006;
          float n=fbm(p+fbm(p*1.7)*.7); float lit=fbm(p+uSunDir.xz*.16+fbm(p*1.7)*.7);
          float den=smoothstep(.62-uCloud*.32,.95-uCloud*.18,n)*smoothstep(.0,.16,d.y);
          float s=max(dot(d,uSunDir),0.);
          vec3 cc=uCloudCol*(.45+clamp((n-lit)*3.5+.5,0.,1.)*.95)+uSunCol*pow(s,9.)*.7*(1.-den*.6)+uFlash*vec3(.7,.8,1.)*n;
          c=mix(c,cc,den*.88);
        }
        gl_FragColor=vec4(min(c,vec3(20.)),1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  return { mesh, u };
}

export class World {
  scene = new THREE.Scene();
  sky: ReturnType<typeof makeSky>;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  uTime = { value: 0 };
  flash = 0;
  private tick: ((dt: number, cam: THREE.Camera) => void)[] = [];
  constructor(renderer: THREE.WebGLRenderer, public mood: Mood, shadowSpan = 260) {
    this.sky = makeSky(mood);
    this.scene.add(this.sky.mesh);
    const env = new THREE.Scene(); env.add(makeSky(mood).mesh);
    const pm = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pm.fromScene(env, 0.02).texture;
    this.scene.environmentIntensity = 0.75;
    pm.dispose();
    this.scene.fog = new THREE.FogExp2(new THREE.Color(mood.hor).lerp(new THREE.Color(mood.top), 0.25), mood.fog);
    this.sun = new THREE.DirectionalLight(mood.sun, mood.sunPower);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -shadowSpan; c.right = c.top = shadowSpan; c.near = 1; c.far = shadowSpan * 6;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = shadowSpan / 300;
    this.hemi = new THREE.HemisphereLight(mood.top, mood.bot, mood.hemi * 3);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.span = shadowSpan;
  }
  private span: number;
  onTick(f: (dt: number, cam: THREE.Camera) => void) { this.tick.push(f); }
  update(dt: number, cam: THREE.Camera, focus: THREE.Vector3) {
    this.uTime.value += dt; this.sky.u.uTime!.value += dt;
    this.flash = Math.max(0, this.flash - dt * 3.5);
    const fl = this.flash * (0.6 + 0.4 * Math.sin(this.uTime.value * 60));
    this.sky.u.uFlash!.value = fl;
    this.hemi.intensity = this.mood.hemi * 3 + fl * 4;
    const s = this.span / 40; // snap so shadows do not shimmer
    this.sun.target.position.set(Math.round(focus.x / s) * s, Math.round(focus.y / s) * s, Math.round(focus.z / s) * s);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sky.u.uSunDir!.value, this.span * 3);
    for (const f of this.tick) f(dt, cam);
  }

  addWater(y = -4) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.sky.u, uFog: { value: this.mood.fog }, uFogCol: { value: (this.scene.fog as THREE.FogExp2).color } },
      vertexShader: `varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vP; uniform float uFog; uniform vec3 uFogCol; ${SKY}
        vec2 g(vec2 p){ float e=.12; float a=fbm(p); return vec2(fbm(p+vec2(e,0.))-a,fbm(p+vec2(0.,e))-a)/e; }
        void main(){
          vec3 v=cameraPosition-vP; float dist=length(v); v/=dist;
          vec2 p=vP.xz; float k=1./(1.+dist*.0012);
          vec2 n=(g(p*.018+uTime*.12)*1.0+g(p*.06-uTime*.2)*.7)*k;
          vec3 N=normalize(vec3(-n.x*.45,1.,-n.y*.45));
          vec3 R=reflect(-v,N); R.y=abs(R.y);
          float f=.03+.97*pow(1.-max(dot(N,v),0.),5.);
          vec3 deep=mix(uBot,uTop,.4)*.28;
          vec3 c=mix(deep,min(skyBase(R),vec3(5.)),clamp(f,0.,1.));
          float crest=smoothstep(.62,.85,fbm(p*.018+uTime*.12))*smoothstep(.45,.7,fbm(p*.13+uTime*.3))*k;
          c+=crest*.35*(uHor+.12);
          float fg=1.-exp(-pow(dist*uFog,2.));
          gl_FragColor=vec4(mix(c,uFogCol,fg),1.);
        }`,
    });
    const w = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), mat);
    w.position.y = y; this.scene.add(w);
    this.onTick((_, cam) => { w.position.x = cam.position.x; w.position.z = cam.position.z; });
  }

  addPuffs(n: number, radius: number, y0: number, y1: number, color: number, opacity = 0.5) {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!;
    for (let i = 0; i < 46; i++) {
      const a = rand(6.28), r = rand(34), x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r * 0.62, s = rand(10, 28);
      const q = g.createRadialGradient(x, y, 0, x, y, s);
      q.addColorStop(0, "rgba(255,255,255,.16)"); q.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = q; g.fillRect(0, 0, 128, 128);
    }
    const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color, opacity, depthWrite: false, transparent: true });
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(mat), a = rand(6.28), r = radius * Math.sqrt(rand(0.05, 1));
      s.position.set(Math.cos(a) * r, rand(y0, y1), Math.sin(a) * r);
      const k = rand(180, 480); s.scale.set(k, k * 0.6, 1); this.scene.add(s);
    }
  }

  addRain(n = 4000, box = 90) {
    const g = new THREE.BufferGeometry(), p = new Float32Array(n * 6), e = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = rand(box), y = rand(box), z = rand(box);
      p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1;
    }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("aE", new THREE.BufferAttribute(e, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: this.uTime, uB: { value: box } },
      vertexShader: `attribute float aE; uniform float uTime,uB; varying float vA;
        void main(){ vec3 vel=vec3(9.,-75.,4.); vec3 c=cameraPosition; vec3 q=position+vel*uTime;
          q=mod(q-c,uB)-uB*.5+c; q-=vel*aE*.022; vA=1.-aE;
          gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: `varying float vA; void main(){ gl_FragColor=vec4(vec3(.5,.62,.75)*(.12+.3*vA),1.); }`,
    });
    const l = new THREE.LineSegments(g, m); l.frustumCulled = false; this.scene.add(l);
  }

  /** Random lightning with a jagged bolt. Returns nothing; calls onStrike so audio can follow. */
  addLightning(onStrike: () => void, every = 6) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 9, 14), side: THREE.DoubleSide, fog: false });
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.visible = false; mesh.frustumCulled = false; this.scene.add(mesh);
    let t = 3, on = 0;
    this.onTick((dt, cam) => {
      t -= dt; on -= dt; if (on < 0) mesh.visible = false;
      if (t > 0) return;
      t = rand(every * 0.5, every * 1.5); on = 0.22; this.flash = 1;
      const a = rand(6.28), d = rand(900, 1700), P: number[] = [];
      let x = cam.position.x + Math.cos(a) * d, z = cam.position.z + Math.sin(a) * d, y = 750;
      const sx = -Math.sin(a), sz = Math.cos(a);
      while (y > 0) {
        const nx = x + sx * rand(-42, 42), nz = z + sz * rand(-42, 42), ny = y - rand(25, 60), w = 2.4;
        P.push(x - sx * w, y, z - sz * w, x + sx * w, y, z + sz * w, nx, ny, nz, nx - sx * w, ny, nz - sz * w, x - sx * w, y, z - sz * w, nx, ny, nz);
        x = nx; y = ny; z = nz;
      }
      mesh.geometry.dispose(); mesh.geometry = new THREE.BufferGeometry();
      mesh.geometry.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      mesh.visible = true; onStrike();
    });
  }
}

export interface Terrain { height(x: number, z: number, m?: number): number; collide(p: THREE.Vector3, r: number): THREE.Vector3 | null }
interface Box { x0: number; x1: number; z0: number; z1: number; h: number }
const PITCH = 84, ROAD = 24;

interface Tree { x: number; y: number; z: number; s: number; pine: boolean }
/** Low-poly trees, instanced in tiles so only the ones in view are drawn. */
function addTrees(world: World, list: Tree[]) {
  const tint = (g: THREE.BufferGeometry, lo: number, hi: number, y0: number, y1: number) => { const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position!, c: number[] = [], a = new THREE.Color(lo), b = new THREE.Color(hi), m = new THREE.Color(); for (let i = 0; i < p.count; i++) { m.copy(a).lerp(b, clamp((p.getY(i) - y0) / (y1 - y0), 0, 1)); c.push(m.r, m.g, m.b); } q.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); q.deleteAttribute("uv"); return q; };
  const trunk = (h: number) => tint(new THREE.CylinderGeometry(0.035, 0.055, h, 4, 1, true).translate(0, h / 2, 0), 0x2a1c14, 0x3a281c, 0, h);
  const cone = (rad: number, y: number, h: number) => tint(new THREE.ConeGeometry(rad, h, 7, 1, true).translate(0, y + h / 2, 0), 0x0b4a26, 0x2fa552, y, y + h);
  const blob = (rad: number, x: number, y: number, z: number) => tint(new THREE.IcosahedronGeometry(rad, 0).rotateY(x * 9).scale(1, 0.88, 1).translate(x, y, z), 0x145a20, 0x55c23c, y - rad, y + rad);
  const pine = mergeGeometries([trunk(0.25), cone(0.3, 0.14, 0.42), cone(0.23, 0.38, 0.36), cone(0.15, 0.62, 0.38)])!, leafy = mergeGeometries([trunk(0.4), blob(0.33, 0, 0.62, 0), blob(0.24, 0.22, 0.46, 0.08), blob(0.22, -0.18, 0.5, -0.14)])!;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true, envMapIntensity: 0.8 });
  mat.onBeforeCompile = s => { s.uniforms.uTime = world.uTime; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat ph=uTime*1.3+instanceMatrix[3].x*.05+instanceMatrix[3].z*.07; transformed.xz+=vec2(sin(ph),cos(ph*.8))*.025*position.y*position.y;"); s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*.16;"); };
  const tiles = new Map<string, Tree[]>(), T = PITCH * 6; for (const t of list) { const k = `${Math.floor(t.x / T)},${Math.floor(t.z / T)},${t.pine}`; (tiles.get(k) ?? tiles.set(k, []).get(k)!).push(t); }
  const D = new THREE.Object3D(), C = new THREE.Color(), lod: { m: THREE.InstancedMesh; n: number }[] = [];
  for (const ts of tiles.values()) {
    for (let i = ts.length - 1; i > 0; i--) { const j = Math.floor(rand(i + 1)); [ts[i], ts[j]] = [ts[j]!, ts[i]!]; } // shuffled, so a shorter count thins the tile evenly
    const p = ts[0]!.pine, m = new THREE.InstancedMesh(p ? pine : leafy, mat, ts.length);
    ts.forEach((t, i) => { D.position.set(t.x, t.y, t.z); D.rotation.y = rand(6.28); D.scale.set(t.s * rand(0.85, 1.2), t.s, t.s * rand(0.85, 1.2)); D.updateMatrix(); m.setMatrixAt(i, D.matrix); const g = rand(0.8, 1.25); C.setRGB(g * (p ? 0.85 : rand(0.75, 1.25)), g, g * rand(0.75, 1)); m.setColorAt(i, C); });
    m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); world.scene.add(m); lod.push({ m, n: ts.length });
  }
  world.onTick((_, cam) => { for (const { m, n } of lod) { const c = m.boundingSphere!.center, d = Math.hypot(c.x - cam.position.x, c.z - cam.position.z); m.count = Math.ceil(n * clamp(1.35 - d / 1300, 0.22, 1)); m.castShadow = d < 620; } });
}

export class City implements Terrain {
  private cells = new Map<string, Box[]>();
  static R = 2400;
  constructor(world: World, clearR = 0) {
    const boxes: { x: number; z: number; w: number; d: number; y: number; h: number }[] = [];
    const trims: { x: number; y: number; z: number; w: number; h: number; d: number; c: THREE.Color }[] = [];
    const neon = [0x25e0ff, 0xff4fa0, 0xffb648, 0x7d6bff, 0x46ffb0].map(c => new THREE.Color(c));
    const put = (cx: number, cz: number, s: number, H: number) => {
      const tiers = H > 90 ? [[1, 0, 0.5], [0.78, 0.5, 0.82], [0.52, 0.82, 1]] : H > 45 ? [[1, 0, 0.7], [0.7, 0.7, 1]] : [[1, 0, 1]];
      const col = neon[Math.floor(rand(neon.length))]!;
      tiers.forEach(([k, a, b], i) => {
        const w = s * k!, y = H * a!, h = H * (b! - a!);
        boxes.push({ x: cx, z: cz, w, d: w, y, h });
        this.add({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - w / 2, z1: cz + w / 2, h: y + h });
        if (H > 70 && Math.random() < 0.55) for (const e of [-1, 1]) trims.push({ x: cx + e * w / 2, y: y + h - 0.4, z: cz, w: 0.7, h: 0.9, d: w + 0.7, c: col }, { x: cx, y: y + h - 0.4, z: cz + e * w / 2, w: w + 0.7, h: 0.9, d: 0.7, c: col });
        if (i === 0 && H > 80 && Math.random() < 0.35) {
          const sx = Math.random() < 0.5 ? 1 : -1;
          trims.push({ x: cx + sx * (w / 2 + 0.5), y: y + h * 0.35, z: cz, w: 1, h: h * 0.55, d: 4.5, c: col });
        }
      });
      if (H > 130) {
        trims.push({ x: cx, y: H, z: cz, w: 1.1, h: H * 0.16, d: 1.1, c: new THREE.Color(0.02, 0.02, 0.03) });
        trims.push({ x: cx, y: H * 1.16, z: cz, w: 2.6, h: 2.6, d: 2.6, c: new THREE.Color(0xff3020) });
      }
    };
    // Plan the town first: which blocks are woodland or park, and where the high-rise districts stand.
    const n = Math.ceil(City.R / PITCH), N = n * 2, plan = new Uint8Array(N * N * 4), trees: Tree[] = [], ox = rand(100), oz = rand(100);
    const hs = (x: number, z: number) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5; return v - Math.floor(v); };
    const noise = (x: number, z: number) => { const a = Math.floor(x), b = Math.floor(z), f = x - a, g = z - b, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g); return (hs(a, b) * (1 - u) + hs(a + 1, b) * u) * (1 - w) + (hs(a, b + 1) * (1 - u) + hs(a + 1, b + 1) * u) * w; };
    const turn = rand(6.28), towns = [0, 1, 2, 3, 4].map(k => { const a = turn + k * 1.257, q = rand(1250, 1600); return [Math.cos(a) * q, Math.sin(a) * q, rand(0.6, 0.95)] as const; });
    for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
      const x = (i + 0.5) * PITCH, z = (j + 0.5) * PITCH, d = Math.hypot(x, z); if (d > City.R - 45 || d < clearR) continue;
      const core = Math.min(1, Math.exp(-((d / 520) ** 2)) + towns.reduce((a, [tx, tz, k]) => a + k * Math.exp(-(((x - tx) ** 2 + (z - tz) ** 2) / 270 ** 2)), 0));
      const wild = noise(i * 0.24 + ox, j * 0.24 + oz) * 0.7 + noise(i * 0.6 + oz, j * 0.6 + ox) * 0.3 + clamp((d - 1950) / 900, 0, 0.35) - core * 0.55, central = i >= 1 && i <= 3 && j >= 2 && j <= 6;
      if (central || wild > 0.5 || Math.random() < 0.06) {
        const pond = Math.random() < (central ? 0.35 : 0.12) ? rand(13, 23) : 0, o = ((j + n) * N + i + n) * 4, deep = wild > 0.56, piney = noise(i * 0.35 + 40, j * 0.35 + 9) > 0.5; plan[o] = 255; plan[o + 1] = pond * 10; plan[o + 3] = 255;
        for (let t = 0, m = deep ? 58 : 34; t < m; t++) { const tx = rand(-29, 29), tz = rand(-29, 29); if (Math.hypot(tx, tz) < pond + 4) continue; trees.push({ x: x + tx, y: 0, z: z + tz, s: rand(13, deep ? 27 : 21), pine: Math.random() < (piney ? 0.8 : 0.15) }); }
        continue;
      }
      const H = 22 + rand(45) + core * rand(70, 235);
      if (H > 80 || Math.random() < 0.35) put(x, z, PITCH - ROAD - rand(6, 16), H);
      else for (const a of [-1, 1]) for (const b of [-1, 1]) {
        if (Math.random() < 0.12) { for (let t = 0; t < 4; t++) trees.push({ x: x + a * 15.5 + rand(-9, 9), y: 0, z: z + b * 15.5 + rand(-9, 9), s: rand(9, 15), pine: false }); continue; }
        const w = rand(18, 27), h = H * rand(0.55, 1.1); put(x + a * 15.5, z + b * 15.5, w, h);
        if (h <= 45 && Math.random() < 0.3) for (let t = 0; t < 3; t++) trees.push({ x: x + a * 15.5 + rand(-w, w) * 0.36, y: h, z: z + b * 15.5 + rand(-w, w) * 0.36, s: rand(5, 8), pine: false }); // roof garden
      }
      if (Math.random() < 0.55) for (const e of [-1, 1]) for (let t = -2; t <= 2; t++) trees.push({ x: x + (i % 2 ? e * 29 : t * 12), y: 0, z: z + (i % 2 ? t * 12 : e * 29), s: rand(8, 11), pine: false });
    }
    addTrees(world, trees);
    const planTex = new THREE.DataTexture(plan, N, N); planTex.needsUpdate = true;
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.35 });
    const uN = { value: world.mood.night };
    mat.onBeforeCompile = s => {
      s.uniforms.uNight = uN;
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vWP,vWN; varying float vS;`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          vWP=(instanceMatrix*vec4(position,1.)).xyz; vWN=normal; vS=fract(sin(dot(instanceMatrix[3].xz,vec2(12.98,78.23)))*4375.5);`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
          varying vec3 vWP,vWN; varying float vS; uniform float uNight; float gWin; vec3 gLit;
          float hh(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }`)
        .replace("#include <color_fragment>", `
          vec2 q=abs(vWN.x)>.5?vWP.zy:vWP.xy; vec2 cs=vS>.5?vec2(2.6,3.8):vec2(4.4,3.6); vec2 g=q/cs; vec2 id=floor(g),f=fract(g);
          vec2 fw=max(fwidth(g),vec2(1e-4)); float aa=clamp(1.3-max(fw.x,fw.y)*1.6,0.,1.); float side=step(abs(vWN.y),.5);
          vec2 e0=smoothstep(vec2(.14,.2),vec2(.14,.2)+fw,f)*(1.-smoothstep(vec2(.86,.8)-fw,vec2(.86,.8),f));
          gWin=mix(.42,e0.x*e0.y,aa)*side;
          float r=hh(id+floor(vS*991.)); float th=.52+vS*.25+.16*step(.6,hh(vec2(id.y,vS*77.)));
          float on=mix(1.-th,step(th,r),aa);
          vec3 tint=mix(vec3(1.,.62,.28),vec3(.45,.75,1.),step(.72,fract(r*17.+vS)));
          gLit=tint*on*gWin*(.35+fract(r*31.))*uNight*1.5;
          vec3 wall=mix(vec3(.1,.12,.17),vec3(.25,.21,.22),vS); diffuseColor.rgb=mix(wall,vec3(.03,.045,.07),gWin);
          if(side<.5) diffuseColor.rgb=wall*.6;`)
        .replace("#include <roughnessmap_fragment>", `float roughnessFactor=mix(.75,.14,gWin);`)
        .replace("#include <metalnessmap_fragment>", `float metalnessFactor=mix(.1,.75,gWin);`)
        .replace("#include <emissivemap_fragment>", `totalEmissiveRadiance+=gLit; totalEmissiveRadiance+=vec3(1.,.5,.22)*exp(-vWP.y*.07)*.16*uNight;`);
    };
    const mesh = new THREE.InstancedMesh(geo, mat, boxes.length), M = new THREE.Matrix4();
    boxes.forEach((b, i) => mesh.setMatrixAt(i, M.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y, b.z)));
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; world.scene.add(mesh);

    const tm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), trims.length);
    trims.forEach((b, i) => { tm.setMatrixAt(i, M.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y, b.z)); tm.setColorAt(i, b.c.clone().multiplyScalar(1.7)); });
    tm.frustumCulled = false; world.scene.add(tm);

    const gm = new THREE.MeshStandardMaterial({ color: 0x15171d, roughness: 0.75 }); gm.addEventListener("dispose", () => planTex.dispose());
    gm.onBeforeCompile = s => {
      s.uniforms.uTime = world.uTime; s.uniforms.uNight = uN; s.uniforms.uPlan = { value: planTex };
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vWP;`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;`);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
          varying vec3 vWP; uniform float uTime,uNight; uniform sampler2D uPlan; float gPond;
          vec4 blk(vec2 c){ return texture2D(uPlan,(c+${n}.5)/${N}.); } float gh(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
          float gn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+1.),f.x),f.y); }
          float hh(float p){ return fract(sin(p*127.1)*43758.5); }
          vec3 cars(float across,float along,float road,float fade){
            vec3 c=vec3(0.); for(int k=0;k<4;k++){ float ln=float(k)*5.-7.5; float dir=k<2?1.:-1.;
              float s=along/14.+uTime*dir*(1.+hh(road+float(k))*.8)+hh(road*3.+float(k))*50.; float id=floor(s);
              float a=step(.55,hh(id+road*7.+float(k)*3.)); float w=1.+fade*2.;
              c+=(k<2?vec3(1.,.12,.06):vec3(1.,.9,.7))*a*smoothstep(1.7*w,.2,abs(across-ln))*smoothstep(.22*w,.02,abs(fract(s)-.5))/w; }
            return c; }`)
        .replace("#include <color_fragment>", `
          vec2 q=mod(vWP.xz+${PITCH / 2}.,${PITCH}.)-${PITCH / 2}.; vec2 rid=floor((vWP.xz+${PITCH / 2}.)/${PITCH}.);
          vec2 rd=1.-smoothstep(vec2(11.),vec2(11.6),abs(q)); vec2 cell=floor(vWP.xz/${PITCH}.); vec4 me=blk(cell); vec2 sd=-sign(q);
          vec2 wood=me.r*vec2(blk(cell+vec2(sd.x,0.)).r,blk(cell+vec2(0.,sd.y)).r); wood*=step(.5,mod(rid,5.)); // lanes vanish inside woods, main avenues carry on
          rd*=1.-wood; float road=max(rd.x,rd.y), green=me.r*(1.-road);
          float nz=gn(vWP.xz*.09)*.6+gn(vWP.xz*.45)*.4; vec3 turf=mix(vec3(.008,.085,.018),vec3(.03,.2,.035),nz);
          vec2 mid=vWP.xz-(cell+.5)*${PITCH}.; float ml=length(mid)+(gn(vWP.xz*.12)-.5)*7., pr=me.g*25.5; gPond=green*step(.5,pr)*(1.-smoothstep(pr-.6,pr+.2,ml));
          float path=smoothstep(1.7,1.1,abs(ml-pr-4.5))*step(.5,pr); turf=mix(turf,vec3(.2,.16,.11),path*.7);
          diffuseColor.rgb=mix(vec3(.11,.105,.12),vec3(.022,.024,.03),road); diffuseColor.rgb=mix(diffuseColor.rgb,turf,green); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.004,.05,.075),gPond);
          float ds=rd.x*(1.-rd.y)*smoothstep(.45,.2,abs(q.x))*step(.5,fract(vWP.z/9.))+rd.y*(1.-rd.x)*smoothstep(.45,.2,abs(q.y))*step(.5,fract(vWP.x/9.));
          diffuseColor.rgb+=ds*.35;`)
        .replace("#include <roughnessmap_fragment>", `float roughnessFactor=mix(mix(roughness,1.,green),.16,gPond);`)
        .replace("#include <emissivemap_fragment>", `
          float fd=clamp(length(vViewPosition)/900.,0.,1.);
          vec3 cr=rd.x*(1.-rd.y)*cars(q.x,vWP.z,rid.x+3.,fd)+rd.y*(1.-rd.x)*cars(q.y,vWP.x,rid.y+91.,fd);
          totalEmissiveRadiance+=cr*2.4*uNight; totalEmissiveRadiance+=diffuseColor.rgb*green*.22; // skylight keeps the woods green at dusk
          vec2 lp=vec2(abs(abs(q.x)-12.5),mod(vWP.z,28.)-14.); vec2 lq=vec2(abs(abs(q.y)-12.5),mod(vWP.x,28.)-14.);
          totalEmissiveRadiance+=vec3(1.,.55,.24)*uNight*(exp(-dot(lp,lp)*.035)*(1.-wood.x)+exp(-dot(lq,lq)*.035)*(1.-wood.y))*.42*(1.-green*.5);`);
    };
    const ground = new THREE.Mesh(new THREE.CircleGeometry(City.R, 160).rotateX(-Math.PI / 2), gm);
    ground.receiveShadow = true; world.scene.add(ground);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(City.R, City.R + 6, 8, 160, 1, true), new THREE.MeshStandardMaterial({ color: 0x3a3d46, roughness: 0.9 }));
    wall.position.y = -4; world.scene.add(wall);
  }
  private add(b: Box) {
    for (let i = Math.floor((b.x0 - 6) / PITCH); i <= Math.floor((b.x1 + 6) / PITCH); i++)
      for (let j = Math.floor((b.z0 - 6) / PITCH); j <= Math.floor((b.z1 + 6) / PITCH); j++) {
        const k = i + "," + j; (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(b);
      }
  }
  near(x: number, z: number) { return this.cells.get(Math.floor(x / PITCH) + "," + Math.floor(z / PITCH)) ?? []; }
  height(x: number, z: number, m = 5) {
    let h = 0; for (const b of this.near(x, z)) if (x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m) h = Math.max(h, b.h);
    return h;
  }
  /** Push a sphere out of any building. Returns the contact normal, or null when clear. */
  collide(p: THREE.Vector3, r: number): THREE.Vector3 | null {
    for (const b of this.near(p.x, p.z)) {
      if (p.y - r > b.h) continue;
      const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 0.001) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; return V(dx / d, 0, dz / d); }
      const o = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z, b.h - p.y], m = Math.min(...o), i = o.indexOf(m);
      if (i === 0) { p.x = b.x0 - r; return V(-1); } if (i === 1) { p.x = b.x1 + r; return V(1); }
      if (i === 2) { p.z = b.z0 - r; return V(0, 0, -1); } if (i === 3) { p.z = b.z1 + r; return V(0, 0, 1); }
      p.y = b.h + r; return V(0, 1);
    }
    return null;
  }
}

/** Radius of the canyon railway at a given angle. The track is a wandering closed loop. */
export const railR = (a: number) => 660 + 130 * Math.sin(a * 3 + 0.6) + 50 * Math.sin(a * 5);
export const railAt = (a: number, off = 0) => { const r = railR(a) + off; return V(Math.sin(a) * r, 0, Math.cos(a) * r); };

const hash = (x: number, z: number) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
const step = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Height-field landscape: icebergs rising from the sea, or a desert canyon. */
export class Land implements Terrain {
  private n = 400; private half = 2300; private h: Float32Array;
  constructor(world: World, private kind: "ice" | "canyon") {
    const N = this.n, W = N + 1, cell = this.half * 2 / N; this.h = new Float32Array(W * W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) this.h[j * W + i] = this.shape(i * cell - this.half, j * cell - this.half);
    const g = new THREE.PlaneGeometry(this.half * 2, this.half * 2, N, N).rotateX(-Math.PI / 2), p = g.attributes.position!;
    for (let k = 0; k < p.count; k++) p.setY(k, this.h[k]!); g.computeVertexNormals();
    const ice = kind === "ice", m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: ice ? 0.35 : 0.95, metalness: 0, flatShading: ice });
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP,vWN;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWP=position; vWN=normal;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
        varying vec3 vWP,vWN; float hq(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
        float nq(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hq(i),hq(i+vec2(1,0)),f.x),mix(hq(i+vec2(0,1)),hq(i+1.),f.x),f.y); }`)
        .replace("#include <color_fragment>", ice
          ? `float up=smoothstep(.55,.85,normalize(vWN).y); float ns=nq(vWP.xz*.06)*.6+nq(vWP.xz*.31)*.4; float ln=nq(vec2(vWP.y*.35,(vWP.x+vWP.z)*.02));
             diffuseColor.rgb=mix(mix(vec3(.07,.3,.42),vec3(.32,.6,.7),ln),vec3(.78,.88,.95)*(.85+.2*ns),up); diffuseColor.rgb=mix(vec3(.03,.36,.42),diffuseColor.rgb,smoothstep(-3.,16.,vWP.y));`
          : `float up=smoothstep(.72,.93,normalize(vWN).y); float wob=nq(vWP.xz*.02)*9.; float b=nq(vec2((vWP.y+wob)*.17,3.)); float f=nq(vec2((vWP.y+wob)*.8,(vWP.x-vWP.z)*.04));
             vec3 rock=mix(vec3(.36,.12,.06),vec3(.68,.33,.16),b); rock=mix(rock,vec3(.78,.55,.35),smoothstep(.68,.8,b)); rock*=.72+.45*f;
             vec3 sand=mix(vec3(.6,.36,.2),vec3(.72,.48,.29),nq(vWP.xz*.03))*(.88+.2*nq(vWP.xz*.5)); diffuseColor.rgb=mix(rock,sand,up);`)
        .replace("#include <emissivemap_fragment>", ice ? "totalEmissiveRadiance+=vec3(.01,.1,.13)*(1.-up)*(.4+ln);" : "");
    };
    const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; world.scene.add(mesh);
  }
  private shape(x: number, z: number) {
    if (this.kind === "ice") {
      const lane = step(110, 260, Math.abs(x + Math.sin(z * 0.004) * 60)); // open water down the middle for the convoy
      const n = noise(x * 0.0046 + 9, z * 0.0046) * 0.7 + noise(x * 0.013, z * 0.013 + 4) * 0.3, a = step(0.56, 0.66, n) * lane;
      return -30 + a * (55 + noise(x * 0.01, z * 0.01) * 150 + noise(x * 0.045, z * 0.045) * 26);
    }
    const r = Math.hypot(x, z), d = Math.abs(r - railR(Math.atan2(x, z))) + (noise(x * 0.012, z * 0.012) - 0.5) * 34, n = noise(x * 0.005, z * 0.005), m = noise(x * 0.016 + 7, z * 0.016);
    const top = 78 + step(0.3, 0.42, n) * 44 + step(0.55, 0.64, n) * 48 + step(0.7, 0.8, m) * 34;
    return step(82, 104, d) * top * 0.55 + step(122, 142, d) * top * 0.45 + step(70, 120, d) * noise(x * 0.05, z * 0.05) * 7;
  }
  private at(x: number, z: number) {
    const N = this.n, W = N + 1, c = this.half * 2 / N, u = clamp((x + this.half) / c, 0, N - 0.001), v = clamp((z + this.half) / c, 0, N - 0.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * W + i, h = this.h;
    return (h[k]! * (1 - f) + h[k + 1]! * f) * (1 - g) + (h[k + W]! * (1 - f) + h[k + W + 1]! * f) * g;
  }
  height(x: number, z: number, m = 5) { return Math.max(0, this.at(x, z), ...(m > 0 ? [this.at(x + m, z), this.at(x - m, z), this.at(x, z + m), this.at(x, z - m)] : [])); }
  collide(p: THREE.Vector3, r: number): THREE.Vector3 | null {
    if (p.y - r > this.at(p.x, p.z)) return null;
    const e = 9, n = V(this.at(p.x - e, p.z) - this.at(p.x + e, p.z), 2 * e, this.at(p.x, p.z - e) - this.at(p.x, p.z + e)).normalize();
    if (n.y > 0.62) { p.y = this.at(p.x, p.z) + r; return V(0, 1); }
    n.y = 0; n.normalize(); for (let i = 0; i < 12 && p.y - r <= this.at(p.x, p.z); i++) p.addScaledVector(n, 2);
    if (p.y - r <= this.at(p.x, p.z)) { p.y = this.at(p.x, p.z) + r; return V(0, 1); }
    return n;
  }
}
