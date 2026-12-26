# Step 1 of 3: python3 fetch.py WORK
# Downloads the CC0 sources from Poly Haven into WORK (about 100 MB).
import json,subprocess,os,sys
from concurrent.futures import ThreadPoolExecutor
R=sys.argv[1].rstrip('/')+'/'
T='white_plaster_rough_01 painted_plaster_wall wood_table_worn green_metal_rust concrete_floor_02 concrete_floor_worn_001 hessian_380 sandstone_cracks rock_face_03 aerial_grass_rock palm_tree_bark sandstone_blocks_08 raw_plank_wall clay_roof_tiles_02 rectangular_paving large_red_bricks factory_brick corrugated_iron_02 metal_plate'.split()
M='dutch_ship_large_01 wooden_crate_02 cannon_01 lifebuoy street_lamp_02 potted_plant_02 potted_plant_01 ocean_buoy barrel_03 Barrel_01 exterior_aircon_unit concrete_road_barrier security_camera_01'.split()
def get(u,f):
    os.makedirs(os.path.dirname(f),exist_ok=True)
    if not os.path.exists(f):subprocess.run(['curl','-sf','-m','200','-o',f,u],check=True)
jobs=[]
def info(n):return json.loads(subprocess.run(['curl','-s','-m','60','https://api.polyhaven.com/files/'+n],capture_output=True,text=True).stdout)
for n in T:
    i=info(n)
    for k in ('Diffuse','nor_gl','Rough','AO','Displacement'):
        if k in i:jobs.append((i[k]['1k']['jpg' if k!='Displacement' or 'jpg' in i[k]['1k'] else 'png']['url'],R+f'tex/{n}/{k}.jpg'))
        else:print(n,'no',k)
for n in M:
    g=info(n)['gltf']['1k']['gltf'];jobs.append((g['url'],R+f'mod/{n}/{n}.gltf'))
    for p,x in g['include'].items():
        assert '..' not in p;jobs.append((x['url'],R+f'mod/{n}/{p}'))
for n,ks in (('dutch_ship_large_01',['sails_alpha']),('potted_plant_02',['leaves_alpha'])):
    f=info(n)
    for k in ks:jobs.append((f[k]['1k'].get('png',f[k]['1k'].get('jpg'))['url'],R+f'mod/{n}/textures/{k}.img'))
jobs.append(('https://api.polyhaven.com/assets?type=textures',R+'textures.json'))
with ThreadPoolExecutor(6) as e:list(e.map(lambda j:get(*j),jobs))
print(len(jobs))
