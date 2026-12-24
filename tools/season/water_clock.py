"""Fit an ornamental casing to the atlas Steam Clock. Units are metres.
blender -b --factory-startup -P tools/season/water_clock.py [-- path.blend]
Export only the front elevation, shared at four rotations in the viewer.
"""
import bpy
import json
import math
import sys
from pathlib import Path
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system = "METRIC"
colours = ['231e23','50382b','a87937','e4b558','fbd67b','1e3138','080f1b','cc1524','18603c']
materials = []
for s in colours:
    mat = bpy.data.materials.new('Enamel ' + s)
    mat.diffuse_color = [pow(int(s[i:i+2],16)/255,2.2) for i in (0,2,4)] + [1]
    mat.metallic = .54 if s in colours[1:5] else .18
    materials.append(mat)

parts = []
root = bpy.data.collections.new("Water Street • cast panels")
bpy.context.scene.collection.children.link(root)

# Precision units are mm. Local coordinates are right, up, outward.
def part(shape, color, x, y, z, w, h, d, tilt=0):
    if shape == 0:
        bpy.ops.mesh.primitive_cube_add(size=1)
    elif shape == 1:
        bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.5,depth=1)
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=6,radius=.5)
    o = bpy.context.object
    o.location = Vector((x,-z,y))*.001
    o.scale = Vector((w,d,h))*.001
    o.rotation_euler[1] = -tilt*math.pi/180
    o.data.materials.append(materials[color])
    o.name = ['Trim','Barrel','Boss'][shape]+' • '+str(len(parts))
    for collection in list(o.users_collection):
        collection.objects.unlink(o)
    root.objects.link(o)
    parts.append([shape,color,x,y,z,w,h,d,tilt])

def trim(c,x,y,z,w,h,d,angle=0):
    part(0,c,x,y,z,w,h,d,angle)

# Recessed door with a ventilated plinth and ornamental brass beading.
for h,w,z,c,t in [(126,1450,698,0,240),(285,1420,670,2,44),(359,1320,632,1,98),
                  (930,1030,503,3,20),(969,1060,517,1,53),(1010,1020,503,2,14),
                  (3510,1110,534,1,65),(3565,1168,566,3,39),(3650,1266,614,1,126),
                  (3730,1306,632,3,38),(3790,1286,620,0,65),(5038,1220,590,1,62),
                  (5098,1310,628,3,24),(5144,1340,648,0,66)]:
    trim(c,0,h,z,w,t,52)
trim(0,0,662,520,1040,527,93)
trim(6,0,666,569,742,329,12)
for j in range(7):
    trim(2 if j==6 else 1,0,521+j*45,588,724,24,33)
for side in [-1,1]:
    trim(2,side*392,675,577,21,369,24)
    trim(1,side*468,667,567,95,535,27)
    for x,h in [(456,2265),(366,2148)]:
        part(1,2 if x==366 else 1,side*x,h,515,68,2350 if x==456 else 2076,68)
        for y in [1103,1159,3125,3174]:
            part(1,3,side*x,y,515,101,27,101)
    trim(3,side*414,2224,551,11,2250,14)
    trim(1,side*505,4416,503,88,1215,95)
    trim(3,side*487,4416,556,12,1190,20)
    for y in [3911,4915]:
        part(2,3,side*458,y,565,60,60,38)
# Arched glass inset, pipe manifold and gilded flywheel.
trim(6,0,2114,486,726,2138,10)
for j in range(17):
    a=(j+.5)*math.pi/17
    trim(3,round(363*math.cos(a)),round(3010+363*math.sin(a)),546,76,25,31,round(math.degrees(a)+90))
for j,h in enumerate([1660,1830,1740,1800,1690,1810,1720]):
    x=(j-3)*72
    part(1,2 if j%2 else 1,x,2135,506,51,h,49)
    trim(3,x-10,2135,534,8,h,8)
    for y in [1462,2600,2940]:
        part(1,3,x,y,510,65,29,58)
for wheel,cy in [(224,2084),(140,1730)]:
    for j in range(24):
        a=j*math.tau/24
        trim(3,round(wheel*math.cos(a)),round(cy+wheel*math.sin(a)),555,round(wheel*.275),19,22,round(math.degrees(a)+90))
    for j in range(4):
        trim(2,0,cy,555,wheel*2,18,24,45*j)
    part(2,4,0,cy,568,99,99,41)
# Moulded cornice, whistle pipes and cap.
for x in range(-540,541,90):
    trim(2,x,3640,675,38,91,28)
for x,h in [(-201,515),(-109,629),(110,558),(203,455)]:
    for y,w,t,c in [(5570+h/2,65,h,2),(5570+h,86,35,3),(5620,87,87,1)]:
        part(1,c,x,round(y),213,w,t,w)
# Holiday cedar rope over the upper corners, red and gold fruit.
for side in [-1,1]:
    for j in range(18):
        x,y=side*(582-min(7,j)*33),5132-max(0,10-j)*43
        part(2,8,x,y,685,121,120,109)
        if j%2==0:
            part(2,7 if j%4 else 4,x,y,744,66,66,64)
# Keep a complete four-sided inspection model in the editable scene.
for j in range(1,4):
    obj=bpy.data.objects.new('Elevation '+str(j+1),None)
    obj.instance_type='COLLECTION'
    obj.instance_collection=root
    obj.rotation_euler.z=j*math.pi/2
    bpy.context.scene.collection.objects.link(obj)

out=Path(__file__).resolve().parents[2]/'lib/city/water-clock.json'
out.write_text(json.dumps(dict(colours=[int(x,16) for x in colours],parts=parts),separators=(',',':'))+'\n')
if '--' in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[-1]).absolute()))
