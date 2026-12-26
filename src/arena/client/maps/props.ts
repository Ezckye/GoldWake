import * as T from 'three'
import { haven } from '../haven.ts'
import type { Block } from '../../map.ts'
import type { Face } from './surfaces.ts'

/** Scanned models. They either fill a solid exactly or stand where nobody can walk. */
export type Stand = { at: [number, number, number]; turn?: number; size?: number | [number, number, number]; tint?: number; shade?: number }
const matrix = new T.Matrix4(), place = new T.Matrix4(), shift = new T.Matrix4(), color = new T.Color()
const spin = new T.Quaternion(), up = new T.Vector3(0, 1, 0), at = new T.Vector3(), scale = new T.Vector3()

function put(scene: T.Scene, name: string, stands: Stand[], centered: boolean, shadows: boolean) {
  const parts = haven?.models.get(name)
  if (!parts || !stands.length) return
  const bounds = extent(name)!, middle = bounds.getCenter(new T.Vector3())
  for (const { geometry, material } of parts) {
    const mesh = new T.InstancedMesh(geometry, material, stands.length)
    stands.forEach((s, i) => {
      const k = s.size ?? 1
      place.compose(at.set(...s.at), spin.setFromAxisAngle(up, s.turn ?? 0), Array.isArray(k) ? scale.set(...k) : scale.setScalar(k))
      matrix.copy(place)
      if (centered) matrix.multiply(shift.makeTranslation(-middle.x, -middle.y, -middle.z))
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, color.set(s.tint ?? 0xffffff).multiplyScalar(s.shade ?? 1))
    })
    mesh.castShadow = shadows
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    scene.add(mesh)
  }
}
function extent(name: string) {
  const parts = haven?.models.get(name)
  if (!parts) return
  const box = new T.Box3()
  for (const { geometry } of parts) {
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    box.union(geometry.boundingBox!)
  }
  return box
}
/** Collects everything a map wants, so each model is drawn once however often it appears. */
export class Props {
  private list = new Map<string, Stand[]>()
  private packed = new Map<string, Stand[]>()
  get ready() { return !!haven }
  add(name: string, ...stands: Stand[]) {
    if (!haven) return
    this.list.set(name, [...this.list.get(name) ?? [], ...stands])
  }
  /** Hang a model on a wall. Its own +z faces away from the wall. */
  hang(name: string, f: Face, u: number, y: number, out = 0, size = 1) {
    this.add(name, { at: f.point(u, y, out), turn: Math.atan2(f.nx, f.nz), size })
  }
  /** Fill a solid with whole copies, stretched slightly so the pile matches its cover. */
  fill(name: string, a: Block, r: () => number, shades = [1]) {
    const box = extent(name)
    if (!box) return false
    const unit = box.getSize(new T.Vector3()), base = a.base ?? 0, height = a.h - base
    // Lay the long side along whichever way needs less stretching.
    const options = [false, true].map(turned => {
      const w = turned ? unit.z : unit.x, d = turned ? unit.x : unit.z
      const n = [Math.max(1, Math.round(a.w / w)), Math.max(1, Math.round(height / unit.y)), Math.max(1, Math.round(a.d / d))]
      const k = [a.w / n[0] / w, height / n[1] / unit.y, a.d / n[2] / d]
      return { turned, n, k, cost: k.reduce((sum, v) => sum + Math.abs(Math.log(v)), 0) }
    })
    const { turned, n, k } = options.sort((p, q) => p.cost - q.cost)[0], stands: Stand[] = []
    for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let l = 0; l < n[2]; l++) stands.push({
      at: [a.x + ((i + .5) / n[0] - .5) * a.w, base + (j + .5) / n[1] * height, a.z + ((l + .5) / n[2] - .5) * a.d],
      turn: (turned ? Math.PI / 2 : 0) + (r() < .5 ? Math.PI : 0),
      size: turned ? [k[2] * .992, k[1], k[0] * .992] : [k[0] * .992, k[1], k[2] * .992],
      shade: shades[Math.floor(r() * shades.length)] * (name === 'crate' ? 2.1 : 1.35),
    })
    this.packed.set(name, [...this.packed.get(name) ?? [], ...stands])
    return true
  }
  build(scene: T.Scene) {
    for (const [name, stands] of this.list) put(scene, name, stands, false, true)
    for (const [name, stands] of this.packed) put(scene, name, stands, true, true)
  }
}
