"""Editable, original 48-bay Harbour Centre lookout study (Blender 4.5).
Run from the Atlas checkout: blender -b -t 2 -P tools/lookout/build.py
Optionally append -- path/to/study.blend to keep the linked radial instances.
"""
import math
from pathlib import Path
import json
import sys
import bpy
from mathutils import Matrix, Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
N = 48
theta = math.tau / N
vertices, faces, slots, materials, palette = [], [], [], [], []
# slot family is the index of the shared PBR finish in secondary-landmarks
alloy = (0, 0xbdbdb2)
highlight = (0, 0xf2eee2)
silver = (1, 0x979fa1)
dark = (1, 0x39444a)
shadow = (0, 0x4b5559)
soffit = (0, 0x89857e)
frame = (1, 0x66777b)
glazing = (2, 0x506976)
light = (3, 0xe5c697)


def add_face(coords, material):
    if material not in palette:
        palette.append(material)
        family, rgb = material
        mat = bpy.data.materials.new(['Enamel', 'Brushed metal', 'Solar glass', 'Fascia light'][family])
        mat.diffuse_color = [(((rgb >> i) & 255) / 255) ** 2.2 for i in (16, 8, 0)] + [1.]
        mat.metallic = [.16, .67, .48, .13][family]
        mat.roughness = [.44, .31, .13, .28][family]
        materials.append(mat)
    slots.append(palette.index(material))
    faces.append(list(range(len(vertices), len(vertices) + len(coords))))
    vertices.extend(coords)


def polar(radius, z, offset):
    angle = (offset - .5) * theta
    return (radius * math.cos(angle), radius * math.sin(angle), z)


def turn(a, b, mat, start=0, end=1):
    add_face([polar(*a, start), polar(*a, end), polar(*b, end), polar(*b, start)], mat)


def strut(a, b, width, depth, material, fraction=.5):
    start, end = Vector(polar(*a, fraction)), Vector(polar(*b, fraction))
    angle = theta * (fraction - .5)
    side = Vector((-math.sin(angle), math.cos(angle), 0)) * width * .5
    out = side.cross(end-start).normalized() * depth * .5
    offsets = [-side-out, -side+out, side+out, side-out]
    for i in range(4):
        p, q = offsets[i-1], offsets[i]
        add_face([start+p, start+q, end+q, end+p], material)
    add_face([end+p for p in offsets], material)
    add_face([start+p for p in reversed(offsets)], material)


# Continuous meridian through a cantilevered concrete dish, ventilated
# shadow gaps, two independently raked glazed levels and an inset lantern.
profile = [
    (6.32, 128, soffit), (7.48, 128.42, frame), (7.48, 128.75, soffit),
    (14.92, 133.62, shadow), (15.53, 133.72, alloy), (15.8, 134.42, dark),
    (15.87, 134.68, light), (16.28, 134.70, silver), (16.4, 134.94, highlight),
    (16.54, 135.47, silver), (16.54, 135.68, dark), (15.98, 135.8, dark),
    (16.08, 136.48, glazing), (16.82, 142.17, dark), (16.89, 142.62, shadow),
    (17.87, 142.62, light), (17.91, 142.72, alloy), (18.0, 143.37, highlight),
    (18.07, 143.58, silver), (18.07, 143.72, dark), (17.55, 143.84, frame),
    (17.58, 144.30, glazing), (18.23, 150.28, dark), (18.26, 150.75, shadow),
    (19.18, 150.75, light), (19.24, 150.86, alloy), (19.29, 151.58, highlight),
    (19.29, 151.81, dark), (19.08, 151.89, silver), (18.97, 152.13, alloy),
    (17.34, 152.82, silver), (17.21, 152.86, alloy), (9.3,155.66, shadow),
    (8.66, 155.67, frame), (8.66, 156.38, silver), (8.87, 156.38, highlight),
    (8.87, 156.61, silver), (.48, 156.70, silver)
]
for a, b in zip(profile, profile[1:]):
    turn(a[:2], b[:2], a[2])

for a, b in [((16.05,135.75),(16.97,142.62)), ((17.65,143.81),(18.36,150.75))]:
    strut(a,b,.13,.22,frame,0.)
    strut(a,b,.07,.18,silver,.50)
    for f in [.14,.79]:
        r,z=[(1-f)*x+f*y for x,y in zip(a,b)]
        turn((r+.09,z),(r+.09,z+.085),dark)
strut((7.37,128.37),(15.26,133.57),.24,.40,alloy)
strut((9.27,155.73),(19.12,152.12),.095,.12,silver)
for z in [155.77,155.94,156.11,156.28]:
    turn((8.78,z),(8.76,z+.075),dark)

mesh=bpy.data.meshes.new('Lookout • radial bay')
mesh.from_pydata(vertices,[],faces)
mesh.update()
for m in materials:
    mesh.materials.append(m)
for poly, slot in zip(mesh.polygons, slots):
    poly.material_index=slot
for j in range(N):
    obj=bpy.data.objects.new('Panorama %02d'%(j+1),mesh)
    obj.matrix_world=Matrix.Rotation(theta*j,4,'Z')
    bpy.context.collection.objects.link(obj)
mesh.calc_loop_triangles()
# Bake one linked wedge in millimetres, Y up. All seams and PBR material
# slots come from Blender's evaluated corner order, including raked panels.
points, lookup, triangles = [], {}, []
for t in mesh.loop_triangles:
    tri=[t.material_index]
    for idx in t.vertices:
        x,y,z=mesh.vertices[idx].co
        v=(round(x*1000),round(z*1000),-round(y*1000))
        if v not in lookup:
            lookup[v]=len(points)
            points.append(v)
        tri.append(lookup[v])
    triangles.append(tri)
dest=Path(__file__).resolve().parents[2]/'lib/city/assets/lookout-bay.json'
dest.write_text(json.dumps(dict(count=N, palette=palette, points=points, triangles=triangles), separators=(',',':'))+'\n')
print('Lookout',len(points),'vertices,',len(triangles)*N,'triangles')
if '--' in sys.argv:
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_location=(0,0,143)
            area.spaces.active.region_3d.view_distance=60
            area.spaces.active.shading.color_type='MATERIAL'
            area.spaces.active.overlay.show_overlays=False
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index('--')+1]).resolve()),compress=True)
