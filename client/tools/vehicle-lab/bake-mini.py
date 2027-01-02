"""Convert the prepared #96 Mini to the race GLB. Requires Python 3, NumPy and Pillow.

Run on the output of prepare-mini.mjs, never on an already baked GLB.
Keep this pass offline. The only inputs are the car's own meshes and colors.
"""
import json
import math
import struct
import sys
import zlib
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

source, output = map(Path, sys.argv[1:])
raw = source.read_bytes()
size = struct.unpack_from('<I', raw, 12)[0]
model = json.loads(raw[20:20 + size])
data = raw[28 + size:]
materials = model['materials']
if len(materials) != 37 or 'textures' in model:
    raise ValueError('Expected the prepared, untextured #96 model')
# The material slots below refer to this specific prepared export.
for index, prefix in {0: '16', 5: '23', 9: '22', 11: '18', 13: '02', 23: '17',
                      33: '03', 34: '29', 35: '07', 36: '06'}.items():
    if not materials[index]['name'].startswith(prefix + ' '):
        raise ValueError('Recheck the material order before baking')
nodes = model['nodes']
meshes = model['meshes']
old_views = model.pop('bufferViews')
old_accessors = model.pop('accessors')
views = model['bufferViews'] = []
accessors = model['accessors'] = []
binary = bytearray()


def read(index):
    a = old_accessors[index]
    view = old_views[a['bufferView']]
    dtype = {5126: '<f4', 5123: '<u2', 5125: '<u4'}[a['componentType']]
    start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(data, dtype, 3 * a['count'] if a['type'] == 'VEC3'
                         else a['count'], start).reshape(-1, 3)


def append(content):
    binary.extend(bytes(-len(binary) % 4))
    views.append(dict(buffer=0, byteOffset=len(binary), byteLength=len(content)))
    binary.extend(content)
    return len(views) - 1


def write(values, kind):
    values = np.asarray(values, dtype='<u2' if kind == 'SCALAR' else '<f4')
    a = dict(bufferView=append(values.tobytes()), type=kind, count=len(values),
             componentType=5123 if kind == 'SCALAR' else 5126)
    if kind == 'VEC3':
        a.update(min=values.min(0).tolist(), max=values.max(0).tolist())
    accessors.append(a)
    return len(accessors) - 1


def primitive(mat, p, n, faces, uv=None):
    assert len(p) < 65536
    attrs = dict(POSITION=write(p, 'VEC3'), NORMAL=write(n, 'VEC3'))
    if uv is not None:
        attrs['TEXCOORD_0'] = write(uv, 'VEC2')
    return dict(attributes=attrs, indices=write(np.ravel(faces), 'SCALAR'), material=mat)


def color(mat):
    rgb = np.array(materials[mat]['pbrMetallicRoughness']['baseColorFactor'][:3])
    rgb = np.where(rgb < .0031308, 12.92 * rgb, 1.055 * rgb ** (1 / 2.4) - .055)
    return tuple(np.rint(np.rint(rgb * 31) * (255 / 31)).astype(int)) + (255,)


# Each decal is painted in its own plane. Use the original substrate under
# curved stickers so the livery follows the compound curvature and damage.
tiles = {
    'door': (2, 2, 264, 106), 'sill': (2, 113, 264, 16),
    'visor': (2, 134, 224, 26), 'number': (271, 2, 96, 96),
    'oval': (271, 103, 96, 38), 'tail': (2, 165, 64, 20),
    'rear': (72, 165, 48, 32), 'fin': (125, 165, 56, 24),
    'wing': (2, 202, 182, 24), 'wheel': (377, 2, 128, 128),
}
# The lettering reads outward on both sides but the number stays at the
# front of both doors. Keep independent islands for the two flanks.
tiles.update(doorL=(242, 149, 264, 106), sillL=(242, 261, 264, 16), finL=(170, 228, 56, 24))
atlas = Image.new('RGBA', (512, 280))
patches = {}
kept = {}
new_meshes = []


def collect(name, mat, faces):
    if len(faces):
        patches.setdefault(name, []).append((mat, faces))


for node in nodes:
    if 'mesh' not in node:
        continue
    part = meshes[node['mesh']]['primitives'][0]
    mat = part['material']
    pos, norm = [read(part['attributes'][k]) for k in ('POSITION', 'NORMAL')]
    indices = read(part['indices'])
    triangles = pos[indices]
    # Older prepared exports contain raised APEX GT lettering. Retire
    # just those glyphs, keeping the dashboard and all existing hardware.
    if node['name'] in ('Body Ceramic', 'Body Signal'):
        x, y, z = triangles.mean(1).T
        indices = indices[~((abs(x) < .24) & (y > .43) & (y < .53) & (z < -1.599))]
    if node['name'].startswith('Wheel_'):
        if node['name'].startswith('Wheel_FR '):
            collect('wheel', mat, triangles)
        continue
    if node['name'].startswith('Body ') and mat in [0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 23]:
        x, y, z = triangles.mean(1).T
        mask = np.ones(len(x), dtype=bool)
        if mat == 13:  # Ivory COOPER wordmark shares the roof's material.
            mask = (abs(x) > .708) & (abs(x) < .709) & (y < .33) & (z < 0) & (z > -.52)
        original = mask.copy()
        for name, region in [
            ('sill', (abs(x) > .78) & (y < .22)),
            ('door', (abs(x) > .69) & (y < .76)),
            ('fin', (abs(x) > .69) & (z < -1.3)),
            ('wing', (z < -1.3) & (y > .9) & (y < 1.04)),
            ('rear', (z < -1.3) & (y >= 1.04)),
            ('tail', (z < -1.3) & (y < .3)),
            ('visor', y > 1.1), ('oval', (z > .75) & (z < .98)),
            ('number', z > .98)
        ]:
            collect(name, mat, triangles[mask & region])
            mask &= ~region
        if mat != 13:
            assert not mask.any(), (node['name'], triangles[mask][0])
            continue
        indices = indices[~original]
    ids, order = np.unique(indices, return_inverse=True)
    kept[node['name']] = primitive(mat, pos[ids], norm[ids], order)


def projection(name, points):
    x, y, z = np.moveaxis(points, -1, 0)
    if name in ('door', 'sill', 'fin'):
        return np.stack((-np.sign(x) * z, -y), -1)
    if name in ('number', 'oval', 'wing'):
        return np.stack((x, z), -1)
    if name == 'wheel':
        return np.stack((-z, -y), -1)
    return np.stack((x, -y), -1)


def bake(key):
    left, top, w, h = tiles[key]
    name = key.removesuffix('L')
    side_sign = -1 if key.endswith('L') else 1
    items = patches[name]
    if name in ('door', 'sill', 'fin'):
        items = [(m, t[t[:, :, 0].mean(1)*side_sign > 0]) for m, t in items]
    points = np.concatenate([t for _, t in items])
    flat = projection(name, points).reshape(-1, 2)
    lo, hi = flat.min(0), flat.max(0)
    if name == 'wheel':
        lo, hi = np.full(2, -.263), np.full(2, .263)
    # Two tail patches share a single tile. Mirror neither the logo nor type.
    if name == 'tail':
        lo[0] = flat[flat[:, 0] > 0, 0].min()
    image = Image.new('RGBA', (4*w, 4*h))
    draw = ImageDraw.Draw(image)
    layers = []
    for mat, tris in items:
        if name == 'tail':
            tris = tris[tris[:, :, 0].mean(1) > 0]
        if name == 'wheel' and mat in (17, 35, 36):
            continue
        for tri in tris:
            x, y, z = tri.mean(0)
            depth = {'door': abs(x), 'sill': abs(x), 'tail': -z, 'visor': z,
                     'wheel': x, 'number': y, 'oval': y}.get(name, 0)
            # Curved surfaces can span more depth than the layer spacing.
            if name in ('number', 'oval', 'visor', 'tail'):
                depth = 0 if mat in (0, 5) or (mat == 6 and name == 'tail') else 1
            layers.append((depth, mat, tri))
    for _, mat, tri in sorted(layers, key=lambda t: t[0]):
        xy = (projection(name, tri) - lo) / (hi - lo) * image.size
        draw.polygon([tuple(p) for p in xy], fill=color(mat))
    if name == 'wheel':
        # Retain cutouts between the spokes. A matte sidewall carries the stencil.
        side = Image.new('RGBA', image.size, color(36))
        ImageDraw.Draw(side).ellipse((82, 82, 430, 430), fill=(0, 0, 0, 0))
        side.alpha_composite(image)
        # Keep the original gold pattern and stencil. Paint a narrow inner
        # bevel along each aperture, leaving air between the eight spokes.
        rgba = np.array(side)
        y, x = np.indices(rgba.shape[:2]) - 255.5
        radius = np.hypot(x, y) * (.263 / 256)
        edge = np.asarray(side.getchannel('A').filter(ImageFilter.MinFilter(13))) == 0
        rgba[edge & (radius < .155) & (rgba[:, :, 3] > 0), :3] = (156, 99, 25)
        # Polished edge, dark barrel, gold shoulder and recessed center.
        # The breakpoints correspond to the rings in wheel() below.
        for low, high, shade in [(.178, .185, (148, 156, 165)),
                                 (.172, .178, (247, 247, 239)),
                                 (.167, .172, (74, 82, 90)),
                                 (.160, .167, (41, 41, 49)),
                                 (.154, .160, (173, 115, 25)),
                                 (.056, .062, (189, 132, 33)),
                                 (.025, .030, (49, 49, 49))]:
            rgba[(radius >= low) & (radius < high)] = (*shade, 255)
        image = Image.fromarray(rgba)
    atlas.paste(image.resize((w, h), Image.Resampling.BOX), (left, top))

    def uv(points):
        coords = projection(name, points)
        if name == 'tail':
            coords[..., 0] += np.where(coords[..., 0] < 0, lo[0]+hi[0], 0)
        return ((coords-lo)/(hi-lo)*[w-1, h-1]+[left+.5, top+.5])/atlas.size
    return uv


mapping = {key: bake(key) for key in tiles}
for surface in ['decal', 'rim']:
    materials.append(dict(name='Mini ' + surface, extras=dict(surface=surface),
                          alphaMode='MASK', alphaCutoff=.4, doubleSided=True,
                          pbrMetallicRoughness=dict(baseColorTexture=dict(index=0),
                                                   metallicFactor=0, roughnessFactor=.8)))


# Clip new planes along the same fold boundaries as the body.
def plane(name, points, axis, direction):
    pts = points.reshape(-1, 3).astype(float)
    a, b = [k for k in range(3) if k != axis]
    coords = pts[:, [a, b]]
    # Fit small curved surfaces to the source lettering.
    def basis(u, v):
        return np.array([np.ones_like(u), u, v, u*u, u*v, v*v]).T
    coef = np.linalg.lstsq(basis(*coords.T), pts[:, axis], rcond=None)[0]
    def cuts(k):
        low, high = pts[:, k].min(), pts[:, k].max()
        stops = [[], [.19, .39, .47, .62, .79, 1.19],
                 [-1.49, -1.32, -1.12, -.89, -.52, .52, .89, 1.12, 1.32, 1.49]][k]
        return [low] + [s for s in stops if low < s < high] + [high]
    result = []
    us, vs = cuts(a), cuts(b)
    for u0, u1 in zip(us, us[1:]):
        for v0, v1 in zip(vs, vs[1:]):
            rect = np.zeros((4, 3))
            rect[:, a] = [u0, u1, u1, u0]
            rect[:, b] = [v0, v0, v1, v1]
            rect[:, axis] = basis(rect[:, a], rect[:, b]) @ coef + direction*.0005
            if name in ('door', 'sill'):
                rect[:, axis] = direction*(.708 if name == 'door' else .810)
            result.extend(rect[[[0, 1, 2], [2, 3, 0]]])
    return np.array(result)


decals = []
for key, items in patches.items():
    if key == 'wheel':
        continue
    axis, sign = (2, -1) if key in ('rear', 'tail') else (2, 1) if key == 'visor' else (1, 1)
    if key in ('door', 'sill', 'fin', 'rear', 'wing'):
        pts = np.concatenate([t for _, t in items])
        if key in ('door', 'sill', 'fin'):
            axis = 0
            pieces = [(side, plane(key, pts[pts[:, :, 0].mean(1)*side > 0], 0, side))
                      for side in (-1, 1)]
        else:
            pieces = [(sign, plane(key, pts, axis, sign))]
    else:
        base = dict(number=0, oval=5, visor=5, tail=6)[key]
        pieces = [(sign, np.concatenate([t for mat, t in items if mat == base]).copy())]
    for direction, tri in pieces:
        normals = np.cross(tri[:, 1]-tri[:, 0], tri[:, 2]-tri[:, 0])
        flip = normals[:, axis]*direction < 0
        tri[flip] = tri[flip, ::-1]
        normals[flip] *= -1
        normals /= np.linalg.norm(normals, axis=1)[:, None]
        p = tri.reshape(-1, 3)

        tile = key+'L' if axis == 0 and direction < 0 else key
        decals.append(primitive(37, p, normals.repeat(3, 0), np.arange(len(p)), mapping[tile](p)))


# Fill unused atlas space. Viewed from behind, the Mini's +X is screen left.
# Draw the rounded sponsor letters directly at race resolution, without
# requiring a system font or an external logo file.
paper, scarlet, navy = '#fffaf0', '#de1019', '#102968'
draw = ImageDraw.Draw(atlas)
draw.rectangle((2, 231, 157, 266), fill=paper)
for x in (6, 153):
    draw.ellipse((x-1, 247, x+1, 249), fill='#525261')


def stroke(points):
    draw.line(points, fill=scarlet, width=5, joint='curve')
    for x, y in points:
        draw.ellipse((x-2, y-2, x+2, y+2), fill=scarlet)


stroke([(15, 237), (15, 248), (17, 251), (21, 252), (25, 251), (27, 248), (27, 237)])
stroke([(34, 252), (34, 237), (46, 252), (46, 237)])
stroke([(53, 237), (53, 252)])
for x in (60, 98):
    stroke([(x, 252), (x, 237), (x+9, 237), (x+12, 239), (x+12, 243),
            (x+9, 245), (x+6, 245)])
stroke([(76, 252), (84, 237), (92, 252)])
draw.rectangle((80, 246, 88, 249), fill=scarlet)
stroke([(105, 246), (111, 252)])
stroke([(117, 237), (131, 237)])
stroke([(124, 237), (124, 252)])
draw.rectangle((58, 256, 145, 259), fill=navy)
draw.rectangle((58, 261, 145, 264), fill=scarlet)
# Towing direction marker, with a light keyline for dark custom liveries.
for d, ink in [(0, paper), (2, scarlet)]:
    draw.polygon([(175+d, 256+d), (183-d, 256+d), (183-d, 265+d),
                  (189-2*d, 265+d), (179, 277-2*d), (169+2*d, 265+d),
                  (175+d, 265+d)], fill=ink)


# Small winged hatch badge and a scrutineering sticker. Keep both out of
# the sponsor panel so that it reads even at chase distance.
for i in range(3):
    draw.rectangle((188+i*3, 204+i*4, 237-i*3, 206+i*4), fill='#ced6de')
draw.ellipse((203, 199, 222, 218), fill='#101821', outline=paper, width=2)
draw.rectangle((203, 205, 222, 212), fill=scarlet)
for i, rows in enumerate([(5, 7, 7, 5, 5), (2, 2, 2, 2, 2),
                          (5, 7, 7, 7, 5), (2, 2, 2, 2, 2)]):
    for j, row in enumerate(rows):
        for k in range(3):
            if row & (4 >> k):
                draw.point((206+i*4+k, 206+j), fill=paper)
draw.ellipse((201, 256, 221, 276), fill='#ffce21', outline=paper, width=2)
draw.line([(205, 266), (210, 271), (217, 261)], fill=navy, width=3)


def rear_decal(tile, x, y, z, width, height, slope=(0, 0)):
    left, top, w, h = tile
    a, b = y-height/2, y+height/2
    cuts = [a]+[v for v in (.19, .39, .47, .62, .79) if a < v < b]+[b]
    points, coords, faces = [], [], []
    for low, high in zip(cuts, cuts[1:]):
        k = len(points)
        for u, v in [(0, low), (0, high), (1, high), (1, low)]:
            dx = (.5-u)*width
            points.append([x+dx, v, z+slope[0]*dx+slope[1]*(v-y)])
            coords.append([(left+.5+u*(w-1))/atlas.width,
                           (top+.5+(b-v)/height*(h-1))/atlas.height])
        faces.extend([[k, k+2, k+1], [k, k+3, k+2]])
    normal = np.array([*slope, -1.])
    normal /= np.linalg.norm(normal)
    decals.append(primitive(37, points, [normal]*len(points), faces, coords))


rear_decal((2, 231, 156, 36), 0, .478, -1.5995, .491, .111)
# Reuse the ivory/red COOPER S from the door rather than duplicating ink.
rear_decal((116, 92, 121, 16), 0, .381, -1.5655, .295, .039)
rear_decal((169, 256, 21, 22), .261, .225, -1.568, .058, .059)

rear_decal((188, 199, 50, 20), 0, .672, -1.5655, .123, .048)
# Mirror the number panel's window angle, above the wing and clear of the seal.
rear_decal((201, 256, 21, 21), .395, 1.14, -1.3384, .062, .059, (.108, .292))

# A low-poly, open steel tow eye below the left arrow. Keep the ring
# below the .19 m crease and run the mounting stem into the valance.
def tow_eye():
    points, normals, faces = [], [], []

    def quad(a, b, c, d):
        n = np.cross(np.subtract(b, a), np.subtract(c, a))
        k = len(points)
        points.extend([a, b, c, d])
        normals.extend([n / np.linalg.norm(n)]*4)
        faces.extend([[k, k+1, k+2], [k, k+2, k+3]])

    def ring(i, r, z):
        t = 2*math.pi*i/12
        return [.261+r*math.cos(t), .151+r*math.sin(t), z]

    front, back = -1.61, -1.597
    for i in range(12):
        a, b, c, d = [ring(i, r, z) for r, z in
                      [(.036, front), (.024, front), (.024, back), (.036, back)]]
        e, f, g, h = [ring(i+1, r, z) for r, z in
                      [(.036, front), (.024, front), (.024, back), (.036, back)]]
        quad(a, b, f, e)
        quad(b, c, g, f)
        quad(c, d, h, g)
        quad(d, a, e, h)
    x0, x1, y0, y1 = .252, .270, .176, .186
    base = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    for i, p in enumerate(base):
        q = base[(i+1)%4]
        quad([*p, back], [*q, back], [*q, -1.53], [*p, -1.53])
    return primitive(32, points, normals, faces)


decals.append(tow_eye())


def wheel(side):
    # Preserve tire shoulder and radius. Give the rim and hub actual depth
    # at grazing angles. Clear the fixed calipers at the spoke plane.
    profile = [(-.110, 0), (-.110, .231), (-.086, .263), (.086, .263),
               (.111, .234), (.111, .184), (.116, .177), (.115, .171),
               (.085, .163), (.086, .153), (.094, .143), (.095, .090),
               (.077, .061), (.077, .029), (.089, .024), (.089, 0)]
    pieces = []
    for first, last, mat in [(0, 4, 35), (4, 7, 38), (7, 9, 38), (9, 15, 38)]:
        points, normals, faces = [], [], []
        for k in range(first, last+1):
            x, r = profile[k]
            before = profile[max(k-1, first)]
            after = profile[min(k+1, last)]
            dx, dr = np.subtract(after, before)
            for j in range(20):
                a = math.tau*j/20
                c, s = math.cos(a), math.sin(a)
                points.append([side*x, r*c, r*s])
                normals.append([-side*dr, dx*c, dx*s])
                if k == last:
                    continue
                i = (k-first)*20+j
                n = (k-first)*20+(j+1)%20
                if r:
                    faces.append([i, n, i+20][::side])
                if profile[k+1][1]:
                    faces.append([n, n+20, i+20][::side])
        normals = np.asarray(normals)
        normals /= np.linalg.norm(normals, axis=1)[:, None]
        uv = mapping['wheel'](np.array(points)*[1, 1, side]) if mat == 38 else None
        pieces.append(primitive(mat, points, normals, faces, uv))
    return pieces


# Rebuild the scene without empty or unreferenced geometry.
new_nodes = []
def rebuild(index):
    node = nodes[index]
    name = node['name']
    if 'mesh' in node and name not in kept:
        return None
    here = len(new_nodes)
    new_nodes.append(node)
    if 'children' in node:
        children = [rebuild(k) for k in node.pop('children')]
        if any(k is not None for k in children):
            node['children'] = [k for k in children if k is not None]
    if name == 'Body' or name.startswith('Wheel_') or 'mesh' in node:
        pieces = decals if name == 'Body' else wheel(1 if name.endswith('R') else -1) if name.startswith('Wheel_') else [kept[name]]
        node['mesh'] = len(new_meshes)
        new_meshes.append(dict(primitives=pieces))
    return here


model['scenes'][0]['nodes'] = [rebuild(k) for k in model['scenes'][0]['nodes']]
used = sorted({p['material'] for mesh in new_meshes for p in mesh['primitives']})
for mesh in new_meshes:
    for part in mesh['primitives']:
        part['material'] = used.index(part['material'])
model.update(nodes=new_nodes, meshes=new_meshes, materials=[materials[i] for i in used])
# One unfiltered RGBA PNG. The offline Node card tool can inflate the same
# data without a native decoder. The browser uses its built-in PNG decoder.
def chunk(tag, content):
    return struct.pack('>I', len(content)) + tag + content + struct.pack('>I', zlib.crc32(tag+content))


rows = b''.join(b'\0'+row.tobytes() for row in np.asarray(atlas))
header = struct.pack('>IIBBBBB', *atlas.size, 8, 6, 0, 0, 0)
png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) +
       chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))
model.update(images=[dict(bufferView=append(png), mimeType='image/png')],
             textures=[dict(source=0, sampler=0)], samplers=[dict(magFilter=9729, minFilter=9729)])
model['buffers'][0]['byteLength'] = len(binary)
binary.extend(bytes(-len(binary) % 4))
meta = json.dumps(model, separators=(',', ':')).encode()
meta += b' ' * (-len(meta) % 4)
output.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 28+len(meta)+len(binary), len(meta), b'JSON') +
                   meta + struct.pack('<I4s', len(binary), b'BIN\0') + binary)
print(len(used), 'materials,', len(new_meshes), 'meshes,', sum(accessors[p['indices']]['count']//3 for m in new_meshes
                                    for p in m['primitives']), 'triangles')
