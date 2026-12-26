// Step 2 of 3: node pack.mjs WORK
// Needs @gltf-transform/core, extensions and functions, and meshoptimizer.
// Turns downloaded glTF models into one small binary the arena can read.
import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {flatten,join,weld,dequantize} from '@gltf-transform/functions'
import {MeshoptSimplifier as S} from 'meshoptimizer';import {writeFileSync} from 'node:fs'
await S.ready
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS),W=process.argv[2]+'/',R=W+'mod/',O=new URL('../../public/fps/haven/',import.meta.url).pathname
// name: [source, wanted nodes, triangle budget]
const want={ship:['dutch_ship_large_01',/./,34000],crate:['wooden_crate_02',/./,1500],cannon:['cannon_01',/barrel|frame|wheel|pusher/,7000],
 ring:['lifebuoy',/./,1800],lamp:['street_lamp_02',/./,4200],plant:['potted_plant_02',/./,7000],buoy:['ocean_buoy',/./,3000],drum:['barrel_03',/./,1400],
 fuel:['Barrel_01',/./,1600],cooler:['exterior_aircon_unit',/rusted$/,2600],block:['concrete_road_barrier',/./,1800],camera:['security_camera_01',/./,1800]}
const head={},chunks=[];let at=0
const put=a=>{const b=Buffer.from(a.buffer,a.byteOffset,a.byteLength),o=at;chunks.push(b);at+=b.length;const pad=(4-at%4)%4;chunks.push(Buffer.alloc(pad));at+=pad;return o}
const textures={}
for(const [name,[src,keep,budget]] of Object.entries(want)){
 const d=await io.read(R+src+'/'+src+'.gltf')
 for(const n of d.getRoot().listScenes()[0].listChildren())if(!keep.test(n.getName())||/dirt|pebbles/.test(n.getName()))n.dispose()
 await d.transform(dequantize(),flatten(),join(),weld())
 let total=0;const prims=[]
 for(const n of d.getRoot().listNodes()){const m=n.getMesh();if(!m)continue
  const M=n.getWorldMatrix();for(const p of m.listPrimitives()){prims.push([p,M]);total+=p.getIndices().getCount()/3}}
 const parts=[]
 const groups=new Map
 for(const [p,M] of prims){const m=p.getMaterial();if(/cooler|camera/.test(name)&&m.getAlphaMode()==='BLEND')continue;(groups.get(m)??groups.set(m,[]).get(m)).push([p,M])}
 for(const [mat,list] of groups){
  const alpha=mat.getAlphaMode(),pos=[],nor=[],U=[],ids=[]
  for(const [p,M] of list){
   const P=p.getAttribute('POSITION').getArray(),N=p.getAttribute('NORMAL').getArray(),T=p.getAttribute('TEXCOORD_0').getArray(),o=pos.length/3
   for(let i=0;i<P.length/3;i++){const [x,y,z]=P.slice(i*3,i*3+3),[a,b,c]=N.slice(i*3,i*3+3),q=[]
    for(let k=0;k<3;k++){pos.push(M[k]*x+M[4+k]*y+M[8+k]*z+M[12+k]);q.push(M[k]*a+M[4+k]*b+M[8+k]*c)}
    const l=Math.hypot(...q)||1;nor.push(...q.map(v=>v/l));U.push(T[i*2],T[i*2+1])}
   for(const i of p.getIndices().getArray())ids.push(i+o)}
  const n=pos.length/3;let I=new Uint32Array(ids);const P32=new Float32Array(pos)
  const goal=Math.floor(Math.max(60,I.length/3*Math.min(1,budget/total)))*3
  const attr=new Float32Array(n*5);for(let i=0;i<n;i++)attr.set([nor[i*3],nor[i*3+1],nor[i*3+2],U[i*2],U[i*2+1]],i*5)
  if(goal<I.length)[I]=S.simplifyWithAttributes(I,P32,3,attr,5,[.3,.3,.3,.6,.6],null,goal,.06,alpha==='MASK'?[]:['LockBorder'].slice(1))
  if(I.length>goal*1.6&&alpha!=='MASK')[I]=S.simplifySloppy(I,P32,3,null,goal,.04)
  const [remap,count]=S.compactMesh(I)
  const min=[1e9,1e9,1e9],max=[-1e9,-1e9,-1e9]
  for(let i=0;i<n;i++)if(remap[i]!==0xffffffff)for(let k=0;k<3;k++){min[k]=Math.min(min[k],pos[i*3+k]);max[k]=Math.max(max[k],pos[i*3+k])}
  const size=max.map((v,k)=>v-min[k]||1),p16=new Uint16Array(count*4),n8=new Int8Array(count*4),uv=new Float32Array(count*2)
  for(let i=0;i<n;i++){const j=remap[i];if(j===0xffffffff)continue
   for(let k=0;k<3;k++){p16[j*4+k]=Math.round((pos[i*3+k]-min[k])/size[k]*65535);n8[j*4+k]=Math.round(nor[i*3+k]*127)}
   uv.set([U[i*2],U[i*2+1]],j*2)}
  const idx=count<65536?new Uint16Array(I):I
  const tex=t=>t&&d.getRoot().listTextures().includes(t)?t.getURI():null
  const skin=mat.getName().replace(/_(glass|bulb)$/,''),lit=skin!==mat.getName()
  textures[skin]??=[src,tex(mat.getBaseColorTexture()),tex(mat.getNormalTexture()),tex(mat.getMetallicRoughnessTexture()),alpha,name]
  parts.push({skin,lit,dull:!/arm/.test(tex(mat.getMetallicRoughnessTexture())),alpha,min,size,vertices:count,indices:I.length,wide:count>=65536,position:put(p16),normal:put(n8),uv:put(uv),index:put(idx)})
 }
 head[name]=parts;console.log(name,total,'->',parts.map(q=>q.indices/3+' '+q.skin+' '+q.alpha).join(', '))
}
let h=Buffer.from(JSON.stringify(head));h=Buffer.concat([h,Buffer.alloc((4-h.length%4)%4,32)]);const l=Buffer.alloc(4);l.writeUInt32LE(h.length)
writeFileSync(O+'models.bin',Buffer.concat([l,h,...chunks]));writeFileSync(W+'skins.json',JSON.stringify(textures));console.log((at/1e6).toFixed(2)+' MB')
