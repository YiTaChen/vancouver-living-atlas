"""Vancouver Art Gallery, Georgia Street portico. Metres, +Z towards plaza.

Regenerate with Blender 4.5:
blender -b --factory-startup -P tools/season/gallery.py [-- path/to/gallery.blend]

Original interpretation informed by Parks Canada's former law courts listing
https://www.pc.gc.ca/apps/dfhd/page_nhs_eng.aspx?id=85
and the city's Georgia Plaza photo (2013 presentation, p.13).
"""
import bpy
from math import sin, cos, pi, atan2, hypot, sqrt
import random
import json
import sys
from pathlib import Path
from mathutils import Matrix, Euler

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
rng = random.Random(1911)
tau = 2*pi
stone, metal, glass, copper, bronze = range(5)
colours = [0xc8bba7, 0x443b31, 0x83969b, 0x59968e, 0x574133]
trim, mid, shade, dark, granite = 0xefe0c9, 0xd2c4ae, 0x9e907c, 0x534b42, 0xaaa69e
materials = {}
prototypes = []
parts = []
unit = Matrix.Rotation(pi/2, 4, 'X')

def prototype(name, vs, faces):
    m = bpy.data.meshes.new(name)
    m.from_pydata(vs, [], faces)
    m.update()
    m.calc_loop_triangles()
    m.materials.append(None)
    prototypes.append(m)
    return len(prototypes)-1

def part(shape,x,y,z,w=1,h=1,d=1,col=mid,finish=stone,rz=0,ry=0,rx=0):
    m = prototypes[shape]
    obj = bpy.data.objects.new(m.name, m)
    obj.matrix_world = (unit @ Matrix.Translation((x,y,z)) @
                        Euler((rx,ry,rz),'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((w,h,d,1)))
    if col not in materials:
        mat = bpy.data.materials.new(f"{col:06x}")
        mat.diffuse_color = [((col>>i & 255)/255)**2.2 for i in (16,8,0)] + [1.]
        mat.metallic = .52 if finish in (metal,copper,bronze) else .02
        materials[col] = mat
    obj.material_slots[0].link = 'OBJECT'
    obj.material_slots[0].material = materials[col]
    scene.collection.objects.link(obj)
    parts.extend([shape,finish,col]+[round(a*1000) for a in (x,y,z,w,h,d,rx,ry,rz)])

def prism(name, outline):
    # Split normals at all moulding edges.
    v, f, n = [], [], len(outline)
    for k in range(n):
        a,b = outline[k-1], outline[k]
        j = len(v)
        v += [(*a,-.5), (*b,-.5), (*b,.5), (*a,.5)]
        f.append((j,j+1,j+2,j+3))
    for s in (-1,1):
        j = len(v)
        v.extend([(x,y,s*.5) for x,y in outline])
        ids = list(range(j,j+n))
        f.append(ids if s==1 else ids[::-1])
    return prototype(name,v,f)

cube = prism('Ashlar', [(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)])

def box(*args,**opts):
    part(cube,*args,**opts)

def lathe(name,profile,n=32,flutes=False):
    v,f=[],[]
    for j,(r,y) in enumerate(profile):
        for i in range(n):
            a=tau*i/n
            radius = r*(1-.053*sin(i*pi/4)**2) if flutes else r
            v.append((radius*sin(a),y,radius*cos(a)))
            if j:
                a0=(j-1)*n+i
                a1=(j-1)*n+(i+1)%n
                f.append([a0,a1,a1+n,a0+n])
    return prototype(name,v,f)

sphere = lathe("Carved stone",[(cos(i*pi/6),sin(i*pi/6)) for i in range(-3,4)],10)
rod = lathe("Bronze rod",[(0,-.5),(1,-.5),(1,.5),(0,.5)],8)
cylinder = lathe("Cylindrical drum",[(0,-.5),(1,-.5),(1,.5),(0,.5)],48)
baluster = lathe("Roof baluster",[(.14,0),(.14,.11),(.093,.16),(.148,.27),
                    (.071,.6),(.095,.73),(.135,.77),(.127,.85)],8)
def bar(x,y,x2,y2,z,height,depth,col=trim,finish=stone):
    box((x+x2)/2,(y+y2)/2,z,hypot(x2-x,y2-y),height,depth,col,finish,rz=atan2(y2-y,x2-x))

def arch(name,outer,inner,arc=pi,segments=24):
    return prism(name,[(r*cos(arc*i/segments),r*sin(arc*i/segments))
               for r,indices in [(outer,range(segments+1)),(inner,range(segments,-1,-1))]
               for i in indices])

arc = arch('Voussoir',1,.83)
fan = arch('Transom',1,.003)
torus = arch('Oculus rim',1,.825,tau-.003)
tympanum = prism('Tympanum',[(-.5,0),(.5,0),(0,1)])

# Side wings and base. The jointed wall behind the entrance is darker in shade.
box(0,9,-14.36,64.4,19.2,27.6,0xb5aa97)
for x, width, face in [(-26.85,11.3,1.28),(-16.4,9.6,0),(0,23.2,-.48),(16.4,9.6,0),(26.85,11.3,1.28)]:
    box(x,9,face-2,width,19.6,4,0xc5b8a5 if x else 0x9b8972)
    for y,h,d,c in [(.28,.76,.28,granite),(.76,.18,.33,shade),(4.15,.23,.27,shade),
                    (4.37,.28,.44,trim),(4.59,.15,.41,mid),(11.83,.18,.16,mid),
                    (16.48,.22,.35,shade),(16.7,.24,.4,trim),(17.4,1.19,.21,mid),
                    (18.13,.3,.44,shade),(18.45,.35,.74,trim),(18.76,.32,.88,mid),
                    (19.07,.31,.45,trim),(20.17,.26,.42,trim)]:
        box(x,y,face,width+.06,h,2*d,c)
    for i in range(round(width/.44)):
        xx = x-width/2+(i+.5)*width/round(width/.44)
        part(baluster,xx,19.18,face-.025,col=mid)
        box(xx,17.96,face+.33,.26,.26,.27,trim)
    for t in (-.476,0,.476):
        box(x+width*t,19.62,face,.5,.94,.59,mid)
    for i in range(6):
        box(x,1.05+i*.54,face+.042,width-.03,.5,.12,rng.choice([0xaca598,0xb2ab9e,0xb6afa3]))
    for xx in (x-width/2+.42,x+width/2-.42):
        box(xx,10.48,face+.18,.81,11.53,.33,mid)
        for y,w,h in [(4.95,1,.41),(5.25,.92,.19),(15.85,.94,.28),(16.19,1.16,.42)]:
            box(xx,y,face+.24,w,h,.46,trim)
for side in (-1,1):
    box(side*31.8,9.05,-13.38,1.25,19.54,29.2,0xbfb09d)
    for y,d,h in [(4.4,1.64,.46),(16.6,1.55,.41),(18.57,2.07,.62),(19.62,1.26,1.43)]:
        box(side*31.74,y,-13.46,d,h,29.92,mid if y!=19.62 else shade)
    for z in [-3,-7.25,-11.5,-15.75,-20,-24.25]:
        for y,h in [(2.32,2.51),(8.27,5.15),(14.04,3.45)]:
            box(side*32.47,y,z,.16,h+.37,2.31,shade)
            box(side*32.58,y,z,.065,h,2.05,0x667880,glass)
            for zz in (-1,0,1):
                box(side*32.66,y,z+zz,.11,h,.069,dark,metal)
            for yy in (-.5,-.18,.18,.5):
                box(side*32.66,y+h*yy,z,.11,.072,2.1,dark,metal)
        box(side*32.54,10.54,z+1.94,.34,11.6,.58,mid)

def window(x,b,z,w,h,round_top=False,door=False):
    y=b+h/2
    box(x,y,z+.105,w+.34,h+.22,.23,0x584d43)
    colour = rng.choice([0x647c85,0x83919a,0x728497,0x9a978c])
    box(x,y,z+.23,w,h,.07,colour,glass)
    for s in (-1,1):
        box(x+s*(w*.5+.16),y,z+.22,.29,h+.16,.46,mid)
        box(x+s*(w*.5-.037),y,z+.305,.1,h,.11,dark,metal)
        box(x+s*(w*.5+.05),y,z+.393,.057,h,.077,trim)
    for u in (-.25,0,.25):
        box(x+w*u,y,z+.29,.071 if u else .104,h,.09,0x302a24,metal)
    for u in (0,.285,.57,.79,1):
        box(x,b+u*h,z+.29,w,.081 if u!=.79 else .146,.099,0x392e26,metal)
    box(x,b-.12,z+.31,w+.74,.22,.56,trim)
    box(x,b-.305,z+.23,w+.47,.15,.37,shade)
    if round_top:
        r = w*.5
        part(fan,x,b+h,z+.22,r,r,.09,colour,glass)
        part(arc,x,b+h,z+.225,r+.326,r+.326,.44,mid)
        part(arc,x,b+h,z+.418,r,r,.077,shade)
        for i in range(1,8):
            a = i*pi/8
            bar(x,b+h,x+r*cos(a),b+h+r*sin(a),z+.335,.07,.13,0x392d23,metal)
        box(x,b+h+r+.162,z+.346,.41,.58,.39,trim)
    else:
        box(x,b+h+.119,z+.22,w+.62,.22,.49,mid)
        box(x,b+h+.307,z+.274,w+.78,.16,.55,trim)
    if door:
        for side in (-1,1):
            xx = x+side*w*.25
            box(xx,b+.87,z+.374,w*.5-.04,1.74,.18,0x533523,bronze)
            box(xx,b+.82,z+.483,w*.5-.34,1.33,.068,0x795538,bronze)
            box(xx,b+1.01,z+.533,w*.5-.61,.32,.068,0x604127,bronze)
            box(x+side*.14,b+1.6,z+.54,.049,.69,.14,0xd2984a,metal)
        box(x,b+3.22,z+.405,w,.25,.17,0x694524,bronze)

for side in (-1,1):
    for x,z in [(14.44,0),(18.54,0),(23.68,1.28),(26.85,1.28),(30.02,1.28)]:
        xx=side*x
        window(xx,1.19,z,1.72,2.27)
        window(xx,5.58,z,1.9,4.23,True)
        window(xx,12.61,z,1.9,2.82)
        box(xx,11.79,z+.21,2.15,.419,.29,shade)
        box(xx,11.79,z+.37,1.97,.29,.09,mid)
for x in (-8.8,-4.4,0,4.4,8.8):
    window(x,4.22,-.48,3.07,4.38,False,True)
    window(x,9.66,-.48,3.07,4.49,True)
    box(x,9.08,-.18,3.52,.53,.52,dark)
    box(x,9.08,.093,3.17,.334,.104,0x947757,bronze)

# Grand staircase, projecting base and ashlar plinth cheeks.
box(0,1.69,2.58,23.82,5.04,6.41,granite)
for i in range(24):
    top = 4.21-i*.176
    z = 5.76+(i+.5)*.326
    box(0,top-.535,z,18.2,1.07,.328,0xb9b4ae if i%2 else 0xbbb6af)
    box(0,top-.046,z+.149,18.26,.092,.086,0xd6cfc3)
for s in (-1,1):
    x=10.498*s
    box(x,1.82,7.501,2.96,4.66,3.66,granite)
    box(x,4.2,7.501,3.17,.38,3.91,trim)
    box(x,4.475,7.5,2.87,.21,3.65,shade)
    for i in range(7):
        box(x, .428+i*.523,9.35,2.91,.48,.23,0xbcb4a8)
    box(10.946*s,2.48,9.51,1.935,1.48,.294,trim)
    box(10.946*s,2.48,9.67,1.755,1.26,.095,0x574739,bronze)
    for j in (-1,1):
        box(10.946*s+.814*j,2.48,9.727,.029,1.156,.025,0xb79668,bronze)
        box(10.946*s,2.48+.562*j,9.727,1.622,.029,.025,0xb79668,bronze)
    for i in range(13):
        box(s*9.49,1.625-i*.172,9.49+i*.328,.95,4.42,.33,granite)
    box(9.49*s,2.92,11.41,1.1,.271,4.99,trim,rx=.49)
    for x in (s*8.71,s*3.18):
        for i in range(5):
            part(rod,x,4.54-i*.967,6.35+i*1.792,.046,.988,.046,0x52402d,bronze)
        part(rod,x,3.174,9.808,.063,9.02,.063,0x785e43,bronze,rx=2.068)

# Recumbent stone lions guarding the flight. The locks are tapered,
# slightly twisted and follow the cheekbones rather than radiating straight out.
lock = lathe("Carved lock",[(.01,-.62),(.46,-.47),(.83,-.21),
                         (.96,.065),(.76,.29),(.46,.398),(.01,.428)],8)
for vertex in prototypes[lock].vertices:
    x,y,z=vertex.co
    vertex.co.x += .17*sin(5.8*y)
    vertex.co.z += .4*(y+.168)**2
prototypes[lock].update()
for side in (-1,1):
    def carve(x,y,z,w,h,d,col=0xc9c1b5,tilt=0):
        part(sphere,side*(10.49+x),4.59+y,7.52+z,w,h,d,col,rx=tilt)
    box(10.49*side,4.669,7.52,2.38,.206,3.323,0xbdb5ac)
    carve(.085,.681,-.304,.811,.729,1.273)
    carve(.058,.873,.559,.708,.895,.721)
    carve(-.046,1.376,.782,.702,.852,.693,0xaea598)
    carve(-.086,1.404,1.011,.621,.861,.496)
    for k in (-1,1):
        for i in range(9):
            a=i*pi*.081+.09
            x=.477*sin(a)
            y=.628*cos(a)+1.451
            part(lock,side*(10.416+k*x),4.59+y,8.797-.074*cos(a),.144,
                 .572+.064*cos(i*6.1),.176,0xc6beb1 if i%2 else 0xb8afa3,
                 rz=k*side*(.8-.182*i),rx=.182)
        for i in range(6):
            part(lock,side*(10.416+k*(.55+.128*sin(i*.75))),6.39-i*.168,
                 8.501-.075*cos(i),.192,.682,.298,0xbcb4a8,
                 rz=k*side*(.52-.155*i),rx=.35)
        for i in range(3):
            part(lock,side*(10.416+k*.096*i),5.701,8.96,
                 .126,.438+.086*cos(i),.165,0xc1baae,rz=k*side*.183*i,rx=.23)
    carve(-.079,1.486,1.327,.44,.493,.445)
    carve(-.079,1.291,1.562,.304,.185,.279,0xb6ad9f)
    carve(-.079,1.134,1.702,.243,.146,.132,0xcfc7ba)
    carve(-.079,1.225,1.799,.212,.048,.055,0x7e7165)
    for sign in (-1,1):
        carve(sign*.409-.073,1.845,1.288,.152,.163,.143)
        carve(sign*.409-.073,1.845,1.377,.08,.094,.075,0x988e82)
        carve(sign*.18-.08,1.509,1.742,.064,.036,.027,0x655e53)
        part(sphere,side*(10.41+sign*.196),6.173,9.236,.164,.069,.084,0xd2cabb,rz=.266*sign*side)
        carve(sign*.256-.08,1.406,1.586,.156,.127,.125,0xb9b4a8)
        carve(sign*.093-.08,1.337,1.734,.142,.162,.146,0xded6ca)
        carve(sign*.517,.643,-.791,.456,.59,.69,0xbcb5a8)
        carve(sign*.461,.384,.92,.245,.278,.752)
        for k in (-1,0,1):
            carve(sign*.461+k*.133,.281,1.546,.102,.108,.176,0xddd6c9)
    carve(-.079,1.476,1.736,.122,.153,.106,0xcbc2b5)
    carve(-.079,1.427,1.871,.113,.064,.06,0x958675)

# Attic bases, fluted shafts with entasis and paired volutes.
base = lathe("Attic moulding",[(.99,0),(.99,.132),(.948,.168),(.962,.204),(.941,.256),
                              (.782,.297),(.771,.339),(.813,.441),(.758,.492)],32)
shaft = lathe("Twenty flutes",[(.762,0),(.762,.13),(.748,2.739),(.69,6.35),(.635,9.62)],80,True)
capital = lathe("Acanthus bell",[(.634,0),(.689,.051),(.692,.141),(.636,.179),
                     (.665,.484),(.797,.817),(.924,.891),(.938,.97),(.816,1.055)],32)
leaf = prism("Palm leaf",[(-.171,0),(-.382,.344),(-.267,.335),(-.477,.63),(-.289,.58),
                          (-.37,.819),(0,1),(.37,.819),(.289,.58),(.477,.63),
                          (.267,.335),(.382,.344),(.171,0)])
spiral = []
for i in range(33):
    t=i/32
    u=2.82*pi*t
    radius=.051+.195*t
    spiral.append((radius*sin(u),radius*cos(u)))
scroll = prism("Spiral",[(x*.85,y*.85) for x,y in spiral]+spiral[::-1])
for x in [-11,-6.6,-2.2,2.2,6.6,11]:
    z=4.306
    box(x,4.438,z,2.084,.433,2.084,mid)
    part(base,x,4.654,z,col=trim)
    part(shaft,x,5.129,z,col=0xe8daca)
    part(capital,x,14.731,z,col=mid)
    for i in range(12):
        a=tau*i/12
        part(leaf,x+.725*sin(a),14.954,z+.725*cos(a),.375,.661,.13,trim,ry=a,rx=.25)
    for s in (-1,1):
        part(rod,x+s*.742,15.629,z,.288,1.868,.288,trim,rx=pi*.5)
        part(cylinder,x+s*.742,15.629,z+.947,.23,.053,.23,shade,rx=pi*.5)
        part(scroll,x+s*.742,15.629,z+1,.91,.91,.09,trim)
    box(x,15.978,z,2.154,.204,2.12,trim)
    box(x,16.177,z,2.246,.193,2.26,mid)
    # Shadowed pilaster behind each marble shaft.
    box(x,10.231,-.112,1.397,12.051,.778,0xb7a790)
    box(x,15.66,.019,1.816,.714,1.191,mid)

# Portico frieze and tympanum with carved rosettes and stepped archivolts.
for y,w,h,face,col in [(16.41,24.31,.301,5.491,shade),(16.62,24.63,.189,5.625,trim),
                        (17.284,24.361,1.182,5.432,mid),(17.92,24.849,.183,5.701,trim),
                        (18.176,24.711,.29,5.59,shade),(18.491,25.235,.341,5.941,trim),
                        (18.816,25.66,.32,6.078,mid),(19.181,25.782,.42,6.23,trim)]:
    box(0,y,(face-1)*.5,w,h,face+1,col)
for i in range(-25,26):
    box(i*.479,18.178,5.711,.244,.235,.336,trim)
part(tympanum,0,19.313,2.45,25.51,4.827,6.673,0xb8ab95)
for side in (-1,1):
    for offset,h,z,d,col in [(-.52,.146,5.943,.43,shade),(-.308,.241,5.982,.501,trim),
                              (0,.325,5.999,.695,mid),(.252,.228,6,.89,trim)]:
        bar(-.13*side,24.092+offset,12.89*side,19.239+offset,z,h,d,col)
    for k in range(22):
        x=.334+k*.475
        box(side*x,23.365-.374*x,5.921,.24,.222,.287,mid,rz=-side*.357)
    for k in range(15):
        x=side*(1.31+.443*k)
        y=20.84-.186*abs(x)+.213*sin(k*.505)
        part(leaf,x,y,5.94,.479,.888-.026*k,.237,trim,rz=side*(.956+.062*k))
    for x in (12.112,):
        box(x*side,19.696,5.399,.93,.683,1.04,mid)
        part(sphere,x*side,20.26,5.407,.351,.457,.347,mid)
part(cylinder,0,21.083,5.854,1.3,.323,1.3,mid,rx=pi/2)
part(torus,0,21.083,6.038,1.291,1.291,.136,trim)
for k in range(10):
    a=k*tau/10
    part(leaf,0,21.083,6.151,.434,.986,.124,trim,rz=a)
part(sphere,0,21.083,6.245,.353,.353,.202,mid)

# Built-in Blender vector lettering keeps the inscription legible without a web font.
def lettering(words,width,height,y,z,xs=(0,),col=0x4b4032):
    curve=bpy.data.curves.new("Inscription",'FONT')
    curve.body=words
    curve.align_x='CENTER'
    curve.align_y='CENTER'
    curve.space_character=1.31
    obj=bpy.data.objects.new('Type master',curve)
    scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh=obj.to_mesh()
    mesh.calc_loop_triangles()
    vs=[v.co.copy() for v in mesh.vertices]
    mx=min(v.x for v in vs)
    my=min(v.y for v in vs)
    dx=max(v.x for v in vs)-mx
    dy=max(v.y for v in vs)-my
    glyph=prototype(words,[((v.x-mx)/dx-.5,(v.y-my)/dy-.5,0) for v in vs],
                    [list(t.vertices) for t in mesh.loop_triangles])
    obj.to_mesh_clear()
    bpy.data.objects.remove(obj,do_unlink=True)
    for x in xs:
        if not x:
            part(glyph,.028,y-.035,z,width,height,1,trim)
        part(glyph,x,y,z+.009,width,height,1,col,bronze)

lettering('VANCOUVER ART GALLERY',18.89,.678,17.273,5.461)
lettering('LAW COURTS',1.337,.129,2.688,9.737,(-10.946,10.946),0xefd8a5)
lettering('1911',.482,.121,2.279,9.737,(-10.946,10.946),0xefd8a5)

# Faceted milk-glass lanterns on the stair cheeks and beneath the portico.
globe=lathe("Opaline glass",[(.204,.167),(.316,.947)],8)
cap=lathe("Lantern canopy",[(.35,.929),(.384,.99),(.379,1.03),(.205,1.12),
              (.109,1.252),(.073,1.29),(.037,1.354)],8)
for x,y,z in [(s*9.49,2.022,13.393) for s in (-1,1)]+[(k*4.4,12.817,2.46) for k in range(-2,3)]:
    if z<3:
        part(rod,x,15.09,z,.031,2.533,.031,dark,metal)
    part(rod,x,y+.094,z,.253,.16,.253,dark,bronze)
    part(globe,x,y,z,col=0xffe8ba,finish=glass)
    part(cap,x,y,z,col=0x544335,finish=bronze)
    for k in range(8):
        a=k*pi/4
        part(rod,x+.26*sin(a),y+.55,z+.26*cos(a),.018,.77,.018,dark,metal,ry=a,rx=.145)

# Oxidised copper drum, flashings, sloping ribs, four lunettes and glazed lantern.
cz=-11
box(0,19.43,cz,21.431,2.17,20.144,0x9e927f)
box(0,20.612,cz,21.83,.35,20.62,mid)
for y,r,h,c in [(20.901,9.61,.641,0x49736e),(22.167,9.17,2.051,0x527e76),
                (23.206,9.443,.384,0x416860),(23.516,9.604,.262,0x6c998b)]:
    part(cylinder,0,y,cz,r,h,r,c,copper)
for k in range(32):
    a=tau*k/32
    for r,w,h,c in [(9.197,1.05,1.414,0x355a57),(9.264,.791,1.18,0x678881)]:
        box(r*sin(a),22.12,cz+r*cos(a),w,h,.116,c,copper,ry=a)
    box(9.255*sin(a+.098),22.12,cz+9.255*cos(a+.098),.25,1.88,.27,0x76978d,copper,ry=a+.098)
profile=[(9.521,23.628),(9.166,23.957),(9.063,24.522),(8.782,26.084),(8.162,27.721),
         (7.291,29.113),(6.057,30.47),(4.749,31.492),(3.514,32.163),(2.224,32.661),(.1,32.98)]
part(lathe('Verdigris cupola',profile,64),0,0,cz,col=0x659e98,finish=copper)
for i in range(16):
    a=tau*i/16
    for (r1,y1),(r2,y2) in zip(profile,profile[1:]):
        r=(r1+r2)*.5+.061
        box(r*sin(a),(y1+y2)*.5,cz+r*cos(a),.187,hypot(y2-y1,r2-r1)+.057,.166,0x79b3a7,copper,
            ry=a,rx=atan2(r2-r1,y2-y1))
for k in range(4):
    a=k*pi/2
    def dormer(shape,r,y,w,h,d,col,finish=copper):
        part(shape,r*sin(a),y,cz+r*cos(a),w,h,d,col,finish,ry=a)
    dormer(cube,9.06,24.217,4.608,1.14,1.589,0x477c74)
    dormer(fan,8.286,24.731,2.306,2.213,2.91,0x437269)
    dormer(fan,9.785,24.734,1.814,1.773,.085,0x788e96,glass)
    dormer(arc,9.879,24.715,2.397,2.326,.347,0x75a599)
    for u in range(-3,4):
        h=1.657*sqrt(1-(u*.25)**2)
        x=9.885*sin(a)+u*.43*cos(a)
        z=cz+9.885*cos(a)-u*.43*sin(a)
        box(x,24.72+h/2,z,.078,h,.094,0x45675e,copper,ry=a)
    dormer(cube,9.822,24.657,5.198,.224,.697,0x84aa9c)
for y,r,h,c,finish in [(32.843,2.086,.452,0x507b71,copper),(33.26,1.776,.464,0x538479,copper),
                      (34.155,1.291,1.358,0x8e9c98,glass),(34.955,1.702,.297,0x7aab9b,copper),
                      (35.212,1.817,.213,0x4b827a,copper)]:
    part(cylinder,0,y,cz,r,h,r,c,finish)
for i in range(12):
    a=i*tau/12
    part(rod,1.362*sin(a),34.178,cz+1.362*cos(a),.104,1.516,.104,0x59847b,copper)
part(lathe("Lantern cap",[(1.778,35.26),(1.469,35.605),(.954,36.03),(.402,36.233),(.238,36.42)]),
     0,0,cz,col=0x538479,finish=copper)
part(sphere,0,36.569,cz,.319,.363,.319,0xc59c51,metal)
part(rod,0,37.324,cz,.061,1.35,.061,0xad8b4c,metal)

# Store each shape once. Placements use millimetres and milliradians.
file=Path(__file__).resolve().parents[2]/"lib/city/gallery-facade.json"
geometry=[]
for m in prototypes:
    geometry.append([[round(q*1000) for v in m.vertices for q in v.co],
                     [i for t in m.loop_triangles for i in t.vertices]])
file.write_text(json.dumps({"geometry":geometry,"parts":parts},separators=(',',':'))+'\n')
print(f"{len(parts)//12} elements, {len(geometry)} prototypes, {file.stat().st_size} bytes")
if '--' in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index('--')+1]).resolve()),compress=True)
