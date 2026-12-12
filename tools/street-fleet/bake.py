"""Blender 4.5 LTS. Bake neutral contact shading to the exact indexed game vertex order."""
import sys, math, json, base64
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import bpy

args = sys.argv[sys.argv.index("--")+1:]
root = Path(args[0]).resolve()
output = Path(__file__).resolve().parents[2] / "lib/city/assets/street-shadow.json"
materials = {}
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def groups(a):
    return list(zip(*[iter(a)]*3))

def sample_vectors(n):
    # Fixed cosine-weighted Hammersley-like spiral. Short rays only darken
    # panel breaks and the area under the arches, leaving sun direction live.
    for i in range(n):
        r = math.sqrt((i+.5)/n)
        q = i*2.399963229728653
        yield Vector((r*math.cos(q),r*math.sin(q),math.sqrt(1-r*r)))

samples = list(sample_vectors(20))

def shade(src, placements):
    raw = src['body']
    points = groups(raw['position'])
    triangles = groups(raw['triangles'])
    normals = groups(raw['normal'])
    wheel_faces, wheel_v = groups(src['wheel']['triangles']), groups(src['wheel']['position'])
    for x,y,z in placements:
        offset = len(points)
        points.extend((a+x,b+y,c+z) for a,b,c in wheel_v)
        triangles.extend((a+offset,b+offset,c+offset) for a,b,c in wheel_faces)
    tree = BVHTree.FromPolygons(points,triangles,all_triangles=True)
    factors=[]
    cache={}
    for coord,normal in zip(points,normals):
        key=coord+normal
        if key not in cache:
            n=Vector(normal)
            origin=Vector(coord)+n*.003
            rotation=n.to_track_quat('Z','Y')
            occlusion=0.
            for s in samples:
                hit=tree.ray_cast(origin,rotation @ s,.196)[3]
                if hit is not None:
                    occlusion += max(0.,1-hit/.196)
            cache[key]=min(15,round(occlusion*15/len(samples)))
        factors.append(cache[key])
    return factors

def encode(factors):
    # One byte per run. High nibble is 1..16 samples, low nibble occlusion.
    rle=bytearray()
    for k in factors:
        if rle and (rle[-1]&15)==k and rle[-1]<240:
            rle[-1]+=16
        else:
            rle.append(k)
    return base64.b64encode(rle).decode('ascii')

def material(coat):
    if coat in materials:return materials[coat]
    painted,r,m=coat
    key="Paint" if painted else ("Glazing" if r<.12 else ("Alloy" if m>.4 else "Trim"))
    mat=bpy.data.materials.new(key)
    mat.use_nodes=True
    nodes=mat.node_tree.nodes
    node=nodes.get('Principled BSDF')
    vertex=nodes.new('ShaderNodeVertexColor')
    vertex.layer_name="Pigment"
    vertex.location=(-460,240)
    mat.node_tree.links.new(vertex.outputs['Color'],node.inputs['Base Color'])
    node.inputs['Metallic'].default_value=m
    node.inputs['Roughness'].default_value=r
    node.inputs['Coat Weight'].default_value=.58 if painted else .08
    node.inputs['Coat Roughness'].default_value=.14
    materials[coat]=mat
    return mat

def make_mesh(raw, label, ao=None):
    mesh=bpy.data.meshes.new(label)
    triangles=groups(raw['triangles'])
    mesh.from_pydata([(x,-z,y) for x,y,z in groups(raw['position'])],[],triangles)
    fins=groups(raw['fleetFinish'])
    options=list(dict.fromkeys(fins))
    for f in options:mesh.materials.append(material(f))
    slots={f:i for i,f in enumerate(options)}
    mesh.polygons.foreach_set("material_index",[slots[fins[a]] for a,_,_ in triangles])
    mesh.polygons.foreach_set("use_smooth",[True]*len(triangles))
    mesh.normals_split_custom_set_from_vertices([(x,-z,y) for x,y,z in groups(raw['normal'])])
    attrs=mesh.color_attributes.new(name="Pigment",type="FLOAT_COLOR",domain="POINT")
    rgba=[]
    for i,(r,g,b) in enumerate(groups(raw['color'])):
        shade=1-ao[i]*.042 if ao else 1.
        rgba.extend((r*shade,g*shade,b*shade,1.))
    attrs.data.foreach_set('color',rgba)
    mesh.update()
    return mesh

def attach(name,geo,collection,parent,pos):
    obj=bpy.data.objects.new(name,geo)
    collection.objects.link(obj)
    obj.parent=parent
    obj.location=pos
    return obj

data={}
order='sport coupe muscle rally sedan wagon hatch taxi patrol suv pickup van camper'.split()
for i,key in enumerate(order):
    src=json.loads((root/(key+'.json')).read_text())
    spec=src['spec']
    sockets=[
        (side*spec['track'],spec['radius'],spec['axleOffset']+end*spec['axle'])
        for side in [-1,1] for end in [-1,1]
    ]
    ao=shade(src,sockets)
    data[key]=[len(ao),encode(ao)]
    print(key,'vertices',len(ao),'baked bytes',len(data[key][1]),flush=True)
    if len(args)>1:
        col=bpy.data.collections.new(spec['name'])
        scene.collection.children.link(col)
        anchor=attach(spec['name'],None,col,None,((i%4-1.5)*3.8,(i//4-1.5)*6,0))
        anchor.empty_display_size=.04
        body=make_mesh(src['body'],spec['name']+' body',ao)
        attach(body.name,body,col,anchor,(0,0,0))
        tyre=make_mesh(src['wheel'],spec['name']+' rim and tyre')
        for x,y,z in sockets:
            attach(('Front ' if z>0 else 'Rear ')+('L' if x>0 else 'R'),tyre,col,anchor,(x,-z,y))
output.write_text(json.dumps(data, separators=(',',':'))+'\n')
if len(args)>1:
    scene.world=bpy.data.worlds.new('Daylight')
    scene.world.color=(.35,.38,.43)
    for x in (-8,2,9):
        lamp=bpy.data.lights.new('Softbox',type='AREA')
        lamp.shape='RECTANGLE'
        lamp.size=3.
        lamp.size_y=26.
        lamp.energy=4300
        attach('Strip light',lamp,scene.collection,None,(x,-2,8))
    bpy.ops.object.camera_add(location=(-18,-34,22))
    camera=bpy.context.object
    camera.rotation_euler=(-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type='ORTHO'
    camera.data.ortho_scale=38
    scene.camera=camera
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                view=area.spaces.active
                view.shading.type='SOLID'
                view.shading.color_type='VERTEX'
                view.overlay.show_overlays=False
                view.region_3d.view_distance=26
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(args[1]).resolve()),compress=True)
