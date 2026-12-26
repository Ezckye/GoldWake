import * as T from 'three'

/** What one particle looks like. Every graphics setting draws the same shapes. */
export const Look = { flash: 0, dust: 1, streak: 2, fire: 3, wisp: 4 } as const
export type Mote = {
  look: number; at: T.Vector3; size: number; life: number
  grow?: number; velocity?: T.Vector3; drag?: number; fall?: number; color?: T.Color; stretch?: T.Vector3; delay?: number
}
type Live = Mote & { born: number; seed: number }
const MOST = 700

const vertexShader = `
  attribute vec4 spot;
  attribute vec4 along;
  attribute vec4 dye;
  attribute vec2 extra;
  varying vec2 vUv;
  varying vec4 vDye;
  varying float vAge;
  varying float vSeed;
  void main() {
    vUv = position.xy;
    vDye = dye;
    vAge = along.w;
    vSeed = extra.x;
    vec4 center = viewMatrix * vec4(spot.xyz, 1.);
    vec3 way = mat3(viewMatrix) * along.xyz;
    if (dot(way, way) > 0.) {
      // A streak runs from its position along the given vector, facing the camera.
      vec3 mid = center.xyz + way * (position.y * .5 + .5);
      vec3 side = normalize(cross(way, mid));
      center.xyz = mid + side * position.x * max(spot.w, -mid.z * .0011);
    } else {
      float a = extra.y;
      center.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * spot.w;
    }
    gl_Position = projectionMatrix * center;
  }
`
const fragmentShader = `
  varying vec2 vUv;
  varying vec4 vDye;
  varying float vAge;
  varying float vSeed;
  uniform vec3 daylight;
  float hash(vec2 p) { vec3 v = fract(p.xyx * vec3(.1031, .103, .0973)); v += dot(v, v.yzx + 33.33); return fract((v.x + v.y) * v.z); }
  float noise(vec2 p) {
    vec2 c = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(c), hash(c + vec2(1., 0.)), f.x), mix(hash(c + vec2(0., 1.)), hash(c + 1.), f.x), f.y);
  }
  float fbm(vec2 p) { float s = 0., k = .5; for (int i = 0; i < 4; i++) { s += k * noise(p); p = p * 2.07 + 11.3; k *= .5; } return s; }
  void main() {
    float r = length(vUv), look = vDye.w;
    vec2 q = vUv * 1.6 + vSeed * 37.;
    vec4 c = vec4(0.);
    if (look < .5) {
      // Burning gas: a white heart, ragged tongues and a dim orange skirt.
      float a = atan(vUv.y, vUv.x), tongues = noise(vec2(a * 1.9 + vSeed * 40., vSeed * 9.)) * noise(vec2(a * 4.6 + 9., vSeed * 23.));
      float reach = mix(.24, 1., tongues * 1.7) * mix(.7, 1., vAge);
      float body = 1. - smoothstep(reach * .15, reach, r + (fbm(q * 2.6) - .5) * .3);
      float heart = exp(-r * r * 26.);
      vec3 hot = mix(vec3(1., .3, .06), vec3(1., .68, .3), body) * vDye.rgb;
      c = vec4((hot * body * body * 5.5 + vec3(1., .9, .72) * heart * 9.) * (1. - vAge * vAge), 0.);
    } else if (look < 1.5 || look > 3.5) {
      float wisp = look > 3.5 ? 1. : 0.;
      float n = fbm(q + vec2(0., -vAge * .5)), edge = 1. - smoothstep(.25, 1., r + (n - .5) * 1.1);
      float a = edge * mix(.62, .3, wisp) * pow(1. - vAge, 1.5) * smoothstep(0., .06, vAge + .02);
      float light = .62 + .55 * clamp(vUv.y * .5 + n, 0., 1.);
      c = vec4(vDye.rgb * daylight * light * a, a);
    } else if (look < 2.5) {
      float a = (1. - smoothstep(0., 1., abs(vUv.x))) * smoothstep(-1., .2, vUv.y) * (1. - vAge);
      c = vec4(vDye.rgb * a * a, 0.);
    } else {
      // The fireball cools from white through orange into soot.
      float n = fbm(q * 1.3 + vAge * .8), ball = 1. - smoothstep(.45, 1., r + (n - .5) * .9);
      float heat = clamp(1.25 - vAge * 1.9 - (n - .45) * 1.1 - r * .35, 0., 1.);
      vec3 glow = vec3(1., .34, .07) * heat * 5. + vec3(1., .8, .45) * pow(heat, 4.) * 9.;
      float a = ball * mix(.4, .85, heat) * (1. - smoothstep(.55, 1., vAge));
      c = vec4((glow + vec3(.05, .045, .04) * daylight) * a, a);
    }
    if (c.a < .002 && max(c.r, max(c.g, c.b)) < .002) discard;
    gl_FragColor = c;
    #include <colorspace_fragment>
  }
`
/** One draw call of camera-facing particles: flame, dust, sparks and tracers. */
export class Fx {
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>
  private live: Live[] = []
  private sets: T.InstancedBufferAttribute[]
  constructor() {
    const g = new T.InstancedBufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    this.sets = [['spot', 4], ['along', 4], ['dye', 4], ['extra', 2]].map(([name, size]) => {
      const a = new T.InstancedBufferAttribute(new Float32Array(MOST * (size as number)), size as number)
      a.setUsage(T.DynamicDrawUsage)
      g.setAttribute(name as string, a)
      return a
    })
    g.instanceCount = 0
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({ vertexShader, fragmentShader, transparent: true, depthWrite: false, side: T.DoubleSide,
      blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
      uniforms: { daylight: { value: new T.Color(1, 1, 1) } } }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
  }
  set daylight(c: T.Color) { this.mesh.material.uniforms.daylight.value.copy(c) }
  add(m: Mote) {
    if (this.live.length >= MOST) this.live.shift()
    this.live.push({ ...m, at: m.at.clone(), velocity: m.velocity?.clone(), born: performance.now() + (m.delay ?? 0), seed: Math.random() })
  }
  clear() { this.live = []; this.mesh.geometry.instanceCount = 0 }
  update(now: number, dt: number) {
    this.live = this.live.filter(m => now - m.born < m.life)
    const [spot, along, dye, extra] = this.sets
    let n = 0
    for (const m of this.live) {
      const t = (now - m.born) / m.life
      if (t < 0) continue
      const v = m.velocity
      if (v) {
        m.at.addScaledVector(v, dt)
        v.multiplyScalar(Math.exp(-dt * (m.drag ?? 0)))
        v.y -= dt * (m.fall ?? 0)
      }
      const size = m.size * (1 + (m.grow ?? 0) * (1 - (1 - t) ** 2.5)), s = m.stretch
      spot.setXYZW(n, m.at.x, m.at.y, m.at.z, size)
      // Sparks stretch along the way they fly.
      if (s) along.setXYZW(n, s.x, s.y, s.z, t)
      else if (m.look === Look.streak && v) along.setXYZW(n, v.x * .022, v.y * .022, v.z * .022, t)
      else along.setXYZW(n, 0, 0, 0, t)
      const c = m.color
      dye.setXYZW(n, c?.r ?? 1, c?.g ?? 1, c?.b ?? 1, m.look)
      extra.setXY(n, m.seed, m.seed * 6.283 + (m.look === Look.dust || m.look === Look.wisp ? t * (m.seed - .5) * 1.4 : 0))
      n++
    }
    this.mesh.geometry.instanceCount = n
    this.mesh.visible = n > 0
    for (const a of this.sets) a.needsUpdate = true
  }
}
