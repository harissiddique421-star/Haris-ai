import bpy, sys, math
from mathutils import Vector, Matrix
src, out, rot = sys.argv[1], sys.argv[2], float(sys.argv[3])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
mesh=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
# apply transforms, face -Y (glTF +Z), feet at 0, height 1.6 m
bpy.context.view_layer.objects.active=mesh; mesh.select_set(True)
for o in bpy.context.scene.objects:
    if o is not mesh and o.type=='EMPTY': pass
mesh.parent=None
mesh.matrix_world = Matrix.Rotation(math.radians(rot),4,'Z') @ mesh.matrix_world
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
vs=mesh.data.vertices
zs=[v.co.z for v in vs]; mn=min(zs); mx=max(zs); h=mx-mn
s=1.6/h
xs=[v.co.x for v in vs]; ys=[v.co.y for v in vs]
cx=(min(xs)+max(xs))/2; cy=(min(ys)+max(ys))/2
for v in vs: v.co=Vector(((v.co.x-cx)*s,(v.co.y-cy)*s,(v.co.z-mn)*s))
H=1.6
# head center: mean of verts in top 12%
top=[v.co for v in vs if v.co.z>H*0.86]
hx=sum(c.x for c in top)/len(top); hy=sum(c.y for c in top)/len(top)
# torso center near chest height
band=[v.co for v in vs if abs(v.co.z-H*0.62)<0.03]
tx=hx; ty=hy
print('head',hx,hy,'torso',tx,ty)
J={'hips':0.50,'spine':0.57,'chest':0.66,'neck':0.79,'head':0.83,'top':1.0}
def P(name):
    z=J[name]*H; f=max(0,min(1,(J[name]-0.5)/0.33))
    return Vector((tx+(hx-tx)*f, ty+(hy-ty)*f, z))
arm=bpy.data.armatures.new('Armature'); ao=bpy.data.objects.new('Armature',arm)
bpy.context.scene.collection.objects.link(ao)
bpy.context.view_layer.objects.active=ao; bpy.ops.object.mode_set(mode='EDIT')
chain=[('root',None),('hips','spine'),('spine','chest'),('chest','neck'),('neck','head'),('head','top')]
eb={}
r=arm.edit_bones.new('root'); r.head=Vector((tx,ty,0)); r.tail=Vector((tx,ty,0.1)); eb['root']=r
prev=r
for a,b in chain[1:]:
    e=arm.edit_bones.new(a); e.head=P(a); e.tail=P(b); e.parent=prev; e.use_connect=False; prev=e; eb[a]=e
bpy.ops.object.mode_set(mode='OBJECT')
# weights by height with smooth blends (hair hanging below the head follows the chest/spine)
def smooth(e0,e1,z):
    t=max(0,min(1,(z-e0)/(e1-e0))); return t*t*(3-2*t)
groups={n:mesh.vertex_groups.new(name=n) for n in ['root','hips','spine','chest','neck','head']}
for v in vs:
    z=v.co.z/H
    # cumulative "how far up" factors
    a=smooth(0.40,0.52,z)  # root->hips
    b=smooth(0.53,0.61,z)  # hips->spine
    c=smooth(0.62,0.70,z)  # spine->chest
    d=smooth(0.76,0.80,z)  # chest->neck
    e=smooth(0.80,0.85,z)  # neck->head
    w={'root':1-a,'hips':a*(1-b),'spine':a*b*(1-c),'chest':a*b*c*(1-d),'neck':a*b*c*d*(1-e),'head':a*b*c*d*e}
    for n,x in w.items():
        if x>1e-3: groups[n].add([v.index],x,'REPLACE')
mod=mesh.modifiers.new('Armature','ARMATURE'); mod.object=ao; mesh.parent=ao
bpy.ops.object.select_all(action='DESELECT'); mesh.select_set(True); ao.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_skins=True, export_animations=False, export_image_format='WEBP' if False else 'AUTO')
print('ok', len(vs))
