import * as T from 'three'
import { load } from './graphics.ts'

// Scanned materials and models from Poly Haven (CC0), prepared by
// scripts/haven. They load before the first map is built. If anything is
// missing the arena falls back to its own generated surfaces.
const layers = ['plaster', 'wood', 'metal', 'cloth', 'concrete', 'paving', 'rock', 'turf', 'bark']
/** Meters covered by one repeat of each close-up layer, in the same order. */
export const spans = [1.7, .8, 1.15, .45, 2.4, 3, 6, 14, 1.3]
/** Whole patterns drawn into the painted sheets, with their real size. */
const patterns = { brick: 2, ashlar: 3, planks: 1.87, tiles: 2.5, paving_slab: 2, ribs: 2.7, tread: .5 }
export type Pattern = keyof typeof patterns
type Part = { skin: string; lit: boolean; dull: boolean; alpha: string; min: number[]; size: number[]; vertices: number; indices: number; wide: boolean
  position: number; normal: number; uv: number; index: number }
export type Piece = { geometry: T.BufferGeometry; material: T.MeshStandardMaterial }
type Haven = { shade: T.DataArrayTexture; bend: T.DataArrayTexture; images: Map<string, HTMLImageElement>; models: Map<string, Piece[]> }
export let haven: Haven | undefined

const root = 'haven/'
async function image(name: string) {
  const i = new Image()
  i.src = root + name + '.webp'
  await i.decode()
  return i
}
function stack(images: HTMLImageElement[], convert: (from: Uint8ClampedArray, to: Uint8Array, at: number) => void) {
  const size = load().textures > 2048 ? 1024 : 512, data = new Uint8Array(size * size * 4 * images.length)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  images.forEach((i, layer) => {
    c.drawImage(i, 0, 0, size, size)
    convert(c.getImageData(0, 0, size, size).data, data, layer * size * size * 4)
  })
  const t = new T.DataArrayTexture(data, size, size, images.length)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.minFilter = T.LinearMipmapLinearFilter
  t.magFilter = T.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}
const header = (file: ArrayBuffer) =>
  JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, new DataView(file).getUint32(0, true)))) as Record<string, Part[]>
function pieces(file: ArrayBuffer, images: Map<string, HTMLImageElement>) {
  const at = 4 + new DataView(file).getUint32(0, true), head = header(file)
  const materials = new Map<string, T.MeshStandardMaterial>()
  const texture = (name: string, color = false) => {
    const source = images.get(name)
    if (!source) return null
    const t = new T.Texture(source)
    t.flipY = false
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = 8
    if (color) t.colorSpace = T.SRGBColorSpace
    t.needsUpdate = true
    return t
  }
  const made = new Map<string, Piece[]>()
  for (const [name, parts] of Object.entries(head)) made.set(name, parts.map(p => {
    const g = new T.BufferGeometry(), packed = new Uint16Array(file, at + p.position, p.vertices * 4), xyz = new Float32Array(p.vertices * 3)
    for (let i = 0; i < p.vertices; i++) for (let k = 0; k < 3; k++) xyz[i * 3 + k] = packed[i * 4 + k] / 65535 * p.size[k] + p.min[k]
    g.setAttribute('position', new T.BufferAttribute(xyz, 3))
    g.setAttribute('normal', new T.BufferAttribute(new Int8Array(file, at + p.normal, p.vertices * 4), 4, true))
    g.setAttribute('uv', new T.BufferAttribute(new Float32Array(file, at + p.uv, p.vertices * 2), 2))
    g.setIndex(new T.BufferAttribute(p.wide ? new Uint32Array(file, at + p.index, p.indices) : new Uint16Array(file, at + p.index, p.indices), 1))
    g.computeBoundingSphere()
    const key = p.skin + p.lit
    let material = materials.get(key)
    if (!material) {
      if (p.lit) {
        material = new T.MeshStandardMaterial({ color: 0x3a2a14, emissive: 0xffb45a, emissiveIntensity: 3.2, roughness: .3 })
      } else {
        const packedMap = texture('m_' + p.skin + '_a')
        material = new T.MeshStandardMaterial({ map: texture('m_' + p.skin + '_c', true), normalMap: texture('m_' + p.skin + '_n'),
          roughnessMap: packedMap, roughness: 1, metalness: p.dull ? 0 : 1,
          ...(!p.dull && { metalnessMap: packedMap, aoMap: packedMap }),
          ...(p.alpha === 'MASK' && { alphaTest: .5, side: T.DoubleSide }) })
      }
      materials.set(key, material)
    }
    return { geometry: g, material }
  }))
  return made
}
/** Fetch everything once. Resolves either way, so a failed download never blocks play. */
export async function fetchHaven() {
  const names = [...layers.flatMap(n => [n + '_c', n + '_n']), ...Object.keys(patterns).flatMap(n => [n, n + '_h'])]
  try {
    const images = new Map<string, HTMLImageElement>(), fetchAll = (list: string[]) =>
      Promise.all(list.map(async n => { images.set(n, await image(n)) }))
    const file = await Promise.all([fetch(root + 'models.bin').then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('models ' + r.status))).then(async file => {
      const skins = new Set(Object.values(header(file)).flat().filter(p => !p.lit).map(p => p.skin))
      await fetchAll([...skins].flatMap(n => ['m_' + n + '_c', 'm_' + n + '_n', 'm_' + n + '_a']))
      return file
    }), fetchAll(names)]).then(([file]) => file)
    haven = {
      images, models: pieces(file, images),
      shade: stack(layers.map(n => images.get(n + '_c')!), (from, to, at) => to.set(from, at)),
      // Red and green lean the surface, blue is roughness. Rows run downward here.
      bend: stack(layers.map(n => images.get(n + '_n')!), (from, to, at) => {
        for (let i = 0; i < from.length; i += 4) {
          to[at + i] = from[i]
          to[at + i + 1] = 255 - from[i + 1]
          to[at + i + 2] = from[i + 2]
          to[at + i + 3] = 255
        }
      }),
    }
  } catch (e) { console.warn('Using generated surfaces:', e) }
}
/** Fill a rectangle of a painted sheet with a scanned pattern. `unit` is pixels per meter. */
export function photo(c: CanvasRenderingContext2D, name: Pattern, height: boolean, unit: number, box: [number, number, number, number], tint?: string) {
  const source = haven?.images.get(height ? name + '_h' : name)
  if (!source) return false
  const fill = c.createPattern(source, 'repeat')!, k = patterns[name] * unit / source.width
  fill.setTransform(new DOMMatrix().scale(k, k))
  c.save()
  c.imageSmoothingQuality = 'high'
  c.fillStyle = fill
  c.fillRect(...box)
  if (tint) {
    c.globalCompositeOperation = 'multiply'
    c.fillStyle = tint
    c.fillRect(...box)
  }
  c.restore()
  return true
}
