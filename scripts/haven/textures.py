# Step 3 of 3: python3 textures.py WORK
# Needs numpy and opencv. Grades the scans to the game's palette and writes webp files.
import cv2,json,numpy as np,os,sys
R=sys.argv[1].rstrip('/')+'/';O=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../public/fps/haven/')
A=json.load(open(R+'textures.json'))
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,0,None)**(1/2.4)-.055)
def rd(n,k,s=1024,g=False):
    p=R+f'tex/{n}/{k}.jpg'
    if not os.path.exists(p):return None
    i=cv2.imread(p,cv2.IMREAD_GRAYSCALE if g else cv2.IMREAD_COLOR);return cv2.resize(i,(s,s),interpolation=cv2.INTER_AREA).astype(np.float32)/255
def wr(n,i,q):cv2.imwrite(O+n+'.webp',np.clip(i*255+.5,0,255).astype(np.uint8),[cv2.IMWRITE_WEBP_QUALITY,q])
def wblur(i,s):
    p=s*2;j=cv2.copyMakeBorder(i,p,p,p,p,cv2.BORDER_WRAP);return cv2.GaussianBlur(j,(0,0),s)[p:-p,p:-p]
# Close-up layers: color relative to its own average, so the game's paint decides the hue.
layers=[('plaster','white_plaster_rough_01',.8,.3,.75),('wood','wood_table_worn',1,.35,.9),('metal','green_metal_rust',.9,.9,1),('cloth','hessian_380',1,.3,.9),
 ('concrete','concrete_floor_02',.9,.4,.55),('paving','concrete_floor_worn_001',1,.4,1),('rock','rock_face_03',.8,.5,.9),('turf','aerial_grass_rock',.6,.55,.8),('bark','palm_tree_bark',.9,.4,.8)]
meta=[]
Y=np.array([.0722,.7152,.2126],np.float32)
for name,src,flat,chroma,power in layers:
    c=lin(rd(src,'Diffuse'));low=wblur(c,140);m=c.mean((0,1));c=c/(low*flat+m*(1-flat))
    ao=rd(src,'AO',g=True);c=c*(ao/ao.mean())[...,None] if ao is not None else c
    y=(c@Y)[...,None];c=(y+(c-y)*chroma)*np.clip(y,1e-3,None)**(power-1);c/=c.mean()
    wr(name+'_c',c*.5,80)
    n=rd(src,'nor_gl');r=rd(src,'Rough',g=True);wr(name+'_n',np.dstack([.5+(r-r.mean())*1.0,n[...,1],n[...,2]]),84)
    meta.append((name,A[src]['dimensions'][0]/1000))
print(meta)
# Whole patterns, graded to the palette. Height becomes the relief the bake reads.
hexc=lambda h:np.array([int(h[i:i+2],16)/255 for i in (4,2,0)],np.float32)
for name,src,target,k,lo in [('brick','large_red_bricks','a35c44',.95,.12),('ashlar','sandstone_blocks_08','d9c29b',.9,.2),('planks','raw_plank_wall','a87848',.85,.12),
  ('tiles','clay_roof_tiles_02','b5593a',.85,.1),('paving_slab','rectangular_paving','cfbb98',.95,.2),('ribs','corrugated_iron_02',None,1,.15),('tread','metal_plate',None,1,.2)]:
    c=lin(rd(src,'Diffuse'));m=c.mean((0,1))
    if target:c=c*(lin(hexc(target))/m)**k
    else:g=c.mean(2);c=np.dstack([g/g.mean()*.62]*3)
    wr(name,srgb(np.clip(c,0,1)),80)
    h=rd(src,'Displacement',g=True);a,b=np.percentile(h,[1,99]);h=np.clip((h-a)/(b-a),0,1)*(1-lo)+lo;wr(name+'_h',h,82)
    print(name,A[src]['dimensions'])
for mat,(src,c,n,a,alpha,model) in json.load(open(R+'skins.json')).items():
    s=1024 if model in('ship','crate','block') else 512;b=R+f'mod/{src}/'
    for t,k,q in((c,'_c',82),(n,'_n',84),(a,'_a',80)):
        if not t:print(mat,'no',k);continue
        i=cv2.imread(b+t,cv2.IMREAD_UNCHANGED);i=cv2.resize(i,(s,s),interpolation=cv2.INTER_AREA)
        import glob
        if k=='_c' and alpha=='MASK':
            f=[x for x in glob.glob(b+'textures/*.img')]
            m=cv2.resize(cv2.imread(f[0],cv2.IMREAD_GRAYSCALE),(s,s),interpolation=cv2.INTER_AREA)
            if len(f)==1:i=np.dstack([i[...,:3],m])
        if i.ndim==3 and i.shape[2]==4 and (alpha=='OPAQUE' or i[...,3].min()==255):i=i[...,:3]
        cv2.imwrite(O+'m_'+mat+k+'.webp',i,[cv2.IMWRITE_WEBP_QUALITY,q])
