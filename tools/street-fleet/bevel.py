"""Build a reusable metric corner for the Atlas trim pieces with Blender 4.5."""
import bmesh
import json
from pathlib import Path

mesh = bmesh.new()
bmesh.ops.create_cube(mesh, size=2)
bmesh.ops.bevel(mesh, geom=list(mesh.edges), offset=.45, segments=3, profile=.5, affect='EDGES')
bmesh.ops.triangulate(mesh, faces=list(mesh.faces))
mesh.verts.index_update()
mesh.normal_update()
payload = {
    "vertices": [[round(v, 6) for v in vert.co] for vert in mesh.verts],
    "triangles": [v.index for f in mesh.faces for v in f.verts]
}
out = Path(__file__).resolve().parents[2] / 'lib/city/assets/street-bevel.json'
out.write_text(json.dumps(payload, separators=(',', ':')) + '\n')
mesh.free()
