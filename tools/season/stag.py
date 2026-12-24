"""Build the Harbour Stag in Blender, then pack its editable curves and meshes.
blender -b --factory-startup -P tools/season/stag.py [-- /tmp/stag.blend]
The source profiles use metres, +Y up and +X towards the muzzle.
"""
import json
import sys
from math import cos, sin, tau, radians
from pathlib import Path

import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"


def local(p):
    return Vector((p[0], -p[2], p[1]))


def packed(v):
    return [round(k * 1000) for k in (v[0], v[2], -v[1])]


palette = {
    "filigree": "e99932", "frame": "ffc356", "antler": "ffe0a1",
    "ribbon": "c50a28", "fold": "7a071e", "silk": "ff3045",
    "gilt": "ffc250", "onyx": "1c1011", "glint": "fff5de",
}
materials = {}
for name, hx in palette.items():
    m = bpy.data.materials.new(name)
    m.diffuse_color = [pow(int(hx[i:i+2],16) / 255, 2.2) for i in (0,2,4)] + [1.]
    m.metallic = .25 if name in ("silk", "ribbon", "fold") else .64
    m.roughness = .25
    materials[name] = m


def add(data, mat):
    data.materials.append(materials[mat])
    obj = bpy.data.objects.new(data.name, data)
    scene.collection.objects.link(obj)
    return obj


def wire(name, points, radius, mat="frame", lamps=0):
    # Each spline remains individually editable, including the antler taper.
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.bevel_depth = .001
    data.bevel_resolution = 1
    data.use_fill_caps = True
    spline = data.splines.new('POLY')
    spline.points.add(len(points) - 1)
    for v, p in zip(spline.points, points):
        v.co = (*local(p), 1)
        v.radius = p[3] if len(p) == 4 else radius
    obj = add(data, mat)
    obj['lamp_pitch_mm'] = lamps


def solid(name, points, faces, mat):
    data = bpy.data.meshes.new(name)
    data.from_pydata([local(p) for p in points], [], faces)
    data.update()
    add(data, mat)


def smooth(profile, u):
    t = u * (len(profile) - 1)
    i = min(int(t), len(profile) - 2)
    q = t - i
    a, b, c, d = (Vector(profile[max(0, min(len(profile)-1, j))])
                  for j in (i-1, i, i+1, i+2))
    return b + (c-a + (2*a-5*b+4*c-d + (3*(b-c)+d-a)*q)*q)*(.5*q)


def ring(profile, u, a):
    x, y, z, height, width, tilt = smooth(profile, u)
    v = height * cos(a)
    return (x - v*sin(radians(tilt)), y + v*cos(radians(tilt)), z+width*sin(a))


def cage(name, profile, count, turns, steps, pitch, hoops=()):
    # Two contra-wound families of wires follow the changing cross-section.
    for k in range(count):
        for sign in (-1, 1):
            path = [ring(profile, i/steps, tau*(k/count+sign*turns*i/steps))
                    for i in range(steps+1)]
            wire(name + " lace", path, 5, "filigree",
                 pitch if sign == 1 and k % 2 == 0 else 0)
    for k in range(4):
        path = [ring(profile, i/(len(profile)-1), k*tau/4) for i in range(len(profile))]
        wire(name + " outline", path, 9, lamps=pitch)
    for u in hoops:
        path = [ring(profile, u, i*tau/20) for i in range(21)]
        wire(name + " hoop", path, 7, lamps=pitch)


def shell(name, profile, mat, sides=12, capped=True):
    points = [ring(profile, i/(len(profile)-1), j*tau/sides)
              for i in range(len(profile)) for j in range(sides)]
    faces = []
    for row in range(len(profile)-1):
        for j in range(sides):
            a = row*sides + j
            b = row*sides + (j+1) % sides
            faces.append([a,b,b+sides,a+sides])
    if capped:
        faces.extend([list(reversed(range(sides))), list(range(len(points)-sides, len(points)))])
    solid(name, points, faces, mat)


def bead(name, x, y, z, rx, ry, rz, mat, sides=10):
    shell(name, [(x+rx*sin(i*tau/12),y,z,ry*max(.1, cos(i*tau/12)),
                  rz*max(.1, cos(i*tau/12)),0) for i in range(-3,4)], mat, sides)


# Haunch, tuck, deep barrel, sternum and withers.
cage("Barrel", [
    (-1.02,1.51,0,.055,.048,0),(-.965,1.47,0,.209,.174,0),
    (-.797,1.433,0,.324,.273,0),(-.588,1.439,0,.341,.306,0),
    (-.345,1.472,0,.283,.266,0),(-.103,1.428,0,.319,.294,0),
    (.17,1.402,0,.369,.325,0),(.408,1.424,0,.411,.316,0),
    (.571,1.419,0,.386,.273,0),(.716,1.426,0,.28,.194,0),
    (.778,1.434,0,.09,.066,0)], 8, .8, 30, 113, (.28,.52,.72))
cage("Neck", [
    (.478,1.491,0,.321,.236,55),(.565,1.669,0,.296,.235,60),
    (.702,1.850,0,.231,.195,61),(.802,2.013,0,.172,.156,62),
    (.854,2.167,0,.155,.127,63),(.924,2.256,0,.133,.107,67)],
    6, .51, 15, 98, (.68,))
cage("Face", [
    (.78,2.245,0,.05,.061,0),(.858,2.266,0,.147,.136,0),
    (.984,2.259,0,.18,.166,0),(1.104,2.223,0,.155,.14,0),
    (1.205,2.196,0,.118,.097,0),(1.337,2.170,0,.096,.084,0),
    (1.430,2.178,0,.083,.081,0),(1.472,2.182,0,.052,.056,0)],
    5, .43, 14, 81, (.415,.82))
bead("Muzzle",1.458,2.221,0,.054,.046,.078,"onyx")
for s in (-1, 1):
    bead("Eye",1.093,2.274,.139*s,.039,.028,.019,"onyx")
    bead("Catchlight",1.102,2.287,.156*s,.008,.008,.005,"glint",6)
    wire("Jaw", [(1.30,2.131,.073*s),(1.415,2.148,.081*s),(1.464,2.153,.047*s)], 5)
    # Cupped leaf-shaped ears with a luminous inner ridge.
    edge = [(.90,2.33,.117*s),(.815,2.449,.213*s),(.622,2.516,.365*s),
            (.689,2.414,.358*s),(.791,2.342,.256*s),(.90,2.33,.117*s)]
    for k, p in enumerate((edge, [edge[0],(.789,2.412,.323*s),edge[2]])):
        wire("Ear", [smooth(p, i/20) for i in range(21)], 10 if k==0 else 6, lamps=64)

# Short upturned tail.
cage("Brush", [(-.89,1.546,0,.042,.04,-59),(-1.,1.59,0,.091,.068,-48),
               (-1.132,1.667,0,.074,.049,-39),(-1.2,1.758,0,.012,.009,-38)],
     4, .25, 8, 90)

# Flexed rear hocks. One foreleg is lifted and folded under the carpus.
for s in (-1,1):
    z = s * .177
    dx = -.13 if s == 1 else .089
    x = -.78+dx
    cage("Hind leg", [
        (-.746,1.492,z,.215,.107,-90),(-.681,1.284,z,.221,.118,-90),
        (-.619+dx*.42,1.095,z,.15,.106,-90),(-.606+dx*.55,.963,z,.120,.087,-90),
        (-.751+dx*.88,.795,z,.085,.062,-90),(x-.077,.625,z,.064,.051,-90),
        (x-.077,.55,z,.044,.039,-90),(x-.028,.31,z,.034,.032,-90),
        (x,.168,z,.052,.043,-90),(x+.034,.095,z,.036,.035,-90)],
        4, .67, 21, 111)
    shell("Hind hoof", [(x+.025,.131,z,.044,.043,-90),
                        (x+.049,.081,z,.077,.061,-90),
                        (x+.075,0,z,.103,.066,-90)], "gilt")
    fore = [(.451,1.478,z,.185,.128,-90),(.451,1.26,z,.155,.115,-90),
            (.422,1.107,z,.096,.076,-90)]
    if s == 1:
        fore += [(.542,1.003,z,.1,.072,-60),(.738,.857,z,.078,.054,-53),
                 (.885,.747,z,.056,.044,-62),(.936,.685,z,.048,.04,-90),
                 (.876,.638,z,.042,.034,-135),(.71,.532,z,.035,.031,-145),
                 (.594,.434,z,.049,.039,-139),(.57,.364,z,.04,.035,-107)]
        hoof = [(.569,.399,z,.04,.038,-110),(.566,.323,z,.064,.048,-113),
                (.595,.251,z,.086,.061,-131)]
    else:
        fore += [(.467,.943,z,.091,.066,-90),(.487,.781,z,.057,.049,-90),
                 (.472,.643,z,.06,.049,-90),(.467,.561,z,.046,.039,-90),
                 (.435,.354,z,.034,.032,-90),(.425,.159,z,.048,.041,-90),
                 (.453,.079,z,.045,.038,-90)]
        hoof = [(.44,.13,z,.046,.043,-90),(.471,.076,z,.08,.058,-90),
                (.50,0,z,.105,.062,-90)]
    cage("Foreleg",fore,4,.58,20,105)
    shell("Fore hoof",hoof,"gilt")

# Outward beams and inward-curled points. Far antler opens further
# lengthwise to preserve the silhouette from the quay.
for s in (-1,1):
    beam = [(.952,2.375,.082,34),(.932,2.521,.159,31),(.821,2.676,.319,26),
            (.612,2.774,.504,23),(.365,2.874,.643,20),(.151,3.083,.684,15),
            (.063,3.303,.605,4)]
    tines = [
        [beam[1],(1.077,2.542,.224,20),(1.173,2.659,.273,14),(1.197,2.791,.294,4)],
        [beam[2],(.934,2.745,.39,18),(1.022,2.886,.425,10),(1.029,2.977,.429,3)],
        [beam[3],(.671,2.91,.569,16),(.690,3.077,.535,10),(.648,3.209,.469,4)],
        [beam[4],(.414,3.021,.659,16),(.432,3.211,.612,11),(.386,3.395,.506,4)],
        [beam[5],(-.011,3.091,.717,10),(-.139,3.178,.648,3)],
    ]
    for n, branch in enumerate([beam]+tines):
        path = []
        steps = 30 if not n else 13
        for i in range(steps+1):
            x,y,z,r = smooth(branch,i/steps)
            if s < 0:
                x -= .238 * (y-2.375)
                y -= .083 * (y-2.375)
                z *= .95
            path.append((x,y,z*s,r*(.72 if n and i == 0 else 1)))
        wire("Crown",path,0,"antler",60)

# Velvet collar with gilded piping, loops and forked ends.
collar = [(.705,1.83,0,.253,.216,61),(.727,1.865,0,.242,.214,61),
          (.764,1.916,0,.228,.201,61),(.790,1.961,0,.212,.191,61)]
shell("Velvet collar", collar,"ribbon",24,capped=False)
for u in (.0, 1.):
    wire("Piping", [ring(collar,u,tau*i/32) for i in range(33)],5,"gilt")


def strip(name, path, mat, steps):
    points = []
    faces = []
    for i in range(steps+1):
        x,y,z,w,ang = smooth(path,i/steps)
        angle = radians(ang)
        for side in (-1,0,1):
            points.append((x-sin(angle)*side*w,y+cos(angle)*side*w,
                           z+(.011 if not side else -.005)))
        if i:
            for k in range(2):
                j = i*3+k
                faces.append([j-3,j-2,j+1,j])
    if mat == "ribbon":
        points[-2] = smooth(path,1-2/steps)[:3]
        wire("Gold notch", points[-3:], 3, "gilt")
    solid(name,points,faces,mat)
    for k in (0,2):
        wire("Gold hem",points[k::3],3,"gilt")


strip("Bow trail",[(.759,1.882,.205,.046,0),(.605,1.761,.235,.055,41),
                   (.420,1.687,.269,.062,-4),(.316,1.672,.320,.06,22),
                   (.215,1.551,.337,.075,47),(.11,1.48,.36,.075,65)],"ribbon",22)
strip("Bow tail",[(.77,1.873,.212,.05,0),(.715,1.724,.207,.053,71),
                  (.674,1.548,.253,.066,96),(.712,1.386,.223,.066,78),
                  (.694,1.277,.253,.059,101)],"ribbon",18)
for s in (-1,1):
    strip("Bow",[(.751+s*x,1.89+y,z,w,a*s) for x,y,z,w,a in
                 [(0,0,.239,.024,0),(.105,.039,.281,.062,13),
                  (.177,.068,.254,.094,15),(.184,.063,.204,.075,25),
                  (.126,.058,.185,.048,20),(0,0,.21,.025,0)]],"silk",21)
bead("Knot",.751,1.89,.275,.072,.062,.051,"ribbon")
bead("Bell",.766,1.79,.288,.049,.052,.05,"gilt")
wire("Bell rim",[(.766+.051*cos(tau*i/18),1.782,.288+.051*sin(tau*i/18))
                 for i in range(19)],4,"gilt")

# Curves occupy only millimetre centreline samples in the web bundle.
# Three builds the tubes at load time instead of shipping thousands of faces.
paths = []
surfaces = {}
for obj in scene.objects:
    colour = int(palette[obj.active_material.name],16)
    if obj.type == "CURVE":
        path = [colour, obj['lamp_pitch_mm']]
        for p in obj.data.splines[0].points:
            path.extend([*packed(p.co),round(p.radius)])
        paths.append(path)
    else:
        xyz, triangles = surfaces.setdefault(str(colour), [[],[]])
        start = len(xyz)//3
        obj.data.calc_loop_triangles()
        for v in obj.data.vertices:
            xyz.extend(packed(v.co))
        for face in obj.data.loop_triangles:
            triangles.extend(start+n for n in face.vertices)
out = Path(__file__).resolve().parents[2]/"lib/city/christmas-stag.json"
data = {"paths":paths,"surfaces":[[int(c), *v] for c,v in surfaces.items()]}
out.write_text(json.dumps(data,separators=(',',':'))+'\n')
print(f"{len(paths)} splines, {out.stat().st_size:,} bytes")
if '--' in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index('--')+1]).resolve()))
