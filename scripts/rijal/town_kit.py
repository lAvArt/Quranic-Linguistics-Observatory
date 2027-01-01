"""Models the pieces the towns are built from and writes public/rijal/world/kit.bin.

usage: blender -b --factory-startup -P town_kit.py -- <kit.bin> <hills.bin>
The second file holds the real hills about some towns, from town_hills.py, and is packed with the pieces.
Every piece is modelled here, by these lines. Its colour and the shade in its corners are kept in the
vertices, so the page needs no textures. One unit is the width of a house; fronts face -Y.
"""
import math, random, sys
import bpy, bmesh
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

out = sys.argv[sys.argv.index("--") + 1]
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
lin = lambda c: tuple((v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in (int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)))
WALL, ROOF, WOOD, DARK, TILE = lin("#f4eee4"), lin("#e8dfd0"), lin("#a5805f"), lin("#3a2a20"), lin("#dcbfa9")
DOME, STONE, LEAF, OLIVE, TRUNK, ROCK, RUST = lin("#4f8a7b"), lin("#f7f0e0"), lin("#a4ad8a"), lin("#b3b697"), lin("#6d4f38"), lin("#f0e9de"), lin("#c4a48a")

class Piece:
    def __init__(self, name): self.name, self.bm = name, bmesh.new(); self.col = self.bm.loops.layers.float_color.new("Color")
    def face(self, pts, color):
        f = self.bm.faces.new([self.bm.verts.new(p) for p in pts])
        for l in f.loops: l[self.col] = (*color, 1)
        return f
    def quad(self, a, b, c, d, color, nu=1, nv=1):
        """Split up, so that the shade in the corners has somewhere to lie."""
        a, b, c, d = map(Vector, (a, b, c, d))
        at = lambda u, v: a.lerp(b, u).lerp(d.lerp(c, u), v)
        for i in range(nu):
            for j in range(nv):
                self.face([at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv)], color)
    def box(self, x, y, z, w, d, h, color, top=None, n=2):
        x0, x1, y0, y1, z1 = x - w / 2, x + w / 2, y - d / 2, y + d / 2, z + h
        self.quad((x0, y0, z), (x1, y0, z), (x1, y0, z1), (x0, y0, z1), color, n, n)
        self.quad((x1, y0, z), (x1, y1, z), (x1, y1, z1), (x1, y0, z1), color, n, n)
        self.quad((x1, y1, z), (x0, y1, z), (x0, y1, z1), (x1, y1, z1), color, n, n)
        self.quad((x0, y1, z), (x0, y0, z), (x0, y0, z1), (x0, y1, z1), color, n, n)
        self.quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), top or color, n, n)
    def room(self, x, y, w, d, h, z=0, roof=ROOF, rim=.045):
        """Walls, and a roof sunk behind its parapet."""
        x0, x1, y0, y1, z1, r, low = x - w / 2, x + w / 2, y - d / 2, y + d / 2, z + h, rim, z + h - .055
        o = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]; i = [(x0 + r, y0 + r), (x1 - r, y0 + r), (x1 - r, y1 - r), (x0 + r, y1 - r)]
        for k in range(4):
            a, b, c, e = o[k], o[(k + 1) % 4], i[(k + 1) % 4], i[k]
            self.quad((*a, z), (*b, z), (*b, z1), (*a, z1), WALL, 3, 3)
            self.quad((*a, z1), (*b, z1), (*c, z1), (*e, z1), STONE)
            self.quad((*c, low), (*e, low), (*e, z1), (*c, z1), WALL)
        self.quad((*i[0], low), (*i[1], low), (*i[2], low), (*i[3], low), roof, 3, 3)
    def door(self, x, y, z, w, h, side=-1, axis="y", color=DARK):
        """A pointed opening, laid just proud of the wall."""
        e = .004 * side
        pts = [(-w / 2, 0), (w / 2, 0), (w / 2, h * .62), (w * .34, h * .84), (0, h), (-w * .34, h * .84), (-w / 2, h * .62)]
        p = [(x + u, y + e, z + v) if axis == "y" else (x + e, y + u, z + v) for u, v in pts]
        self.face(p if (side < 0) == (axis == "y") else p[::-1], color)
    def drum(self, x, y, z, r0, r1, h, color, n=14, top=None, rows=3):
        ring = lambda k: [(x + math.cos(a) * (r0 + (r1 - r0) * k / rows), y + math.sin(a) * (r0 + (r1 - r0) * k / rows), z + h * k / rows) for a in (i / n * math.tau for i in range(n))]
        rings = [ring(k) for k in range(rows + 1)]
        for a, b in zip(rings, rings[1:]):
            for i in range(n): self.face([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]], color)
        self.face(rings[-1], top or color)
    def dome(self, x, y, z, r, h, color, n=20, rows=8):
        prof = [(r * math.cos(t) ** .8, h * math.sin(t)) for t in (k / rows * math.pi / 2 for k in range(rows + 1))]
        for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
            for i in range(n):
                a, b = i / n * math.tau, (i + 1) / n * math.tau
                q = [(x + math.cos(a) * r0, y + math.sin(a) * r0, z + z0), (x + math.cos(b) * r0, y + math.sin(b) * r0, z + z0), (x + math.cos(b) * r1, y + math.sin(b) * r1, z + z1), (x + math.cos(a) * r1, y + math.sin(a) * r1, z + z1)]
                self.face(q if r1 > 1e-4 else q[:3], color)
    def arcade(self, a, b, h, bays, deep=.03, color=STONE, z=0):
        """A wall of pointed arches from a to b."""
        a, b = Vector((*a, z)), Vector((*b, z)); along = (b - a) / bays; up = Vector((0, 0, 1)); back = along.normalized().cross(up) * -deep
        prof = [(.16, 0), (.16, .5), (.22, .66), (.34, .78), (.5, .86), (.66, .78), (.78, .66), (.84, .5), (.84, 0)]
        for k in range(bays):
            s = a + along * k; P = [s + along * u + up * v * h for u, v in prof]; Q = lambda u, v=1: s + along * u + up * v * h
            tops = [Q(u) for u, _ in prof]
            for off, flip in ((Vector(), False), (back, True)):
                F = [[s, P[0], P[1], Q(0, .5)], [P[8], s + along, Q(1, .5), P[7]], [Q(0, .5), P[1], tops[1], Q(0)], [P[7], Q(1, .5), Q(1), tops[7]]] + [[P[i], P[i + 1], tops[i + 1], tops[i]] for i in range(1, 7)]
                for f in F: f = [p + off for p in f]; self.face(f[::-1] if flip else f, color)
            for i in range(8): self.face([P[i], P[i] + back, P[i + 1] + back, P[i + 1]], color)
        self.face([a + up * h, b + up * h, b + up * h + back, a + up * h + back], color)
    def done(self, ground=True, bend=.62, reach=.9, smooth=False):
        bm = self.bm; bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.normal_update()
        tree = BVHTree.FromBMesh(bm); rnd = random.Random(3)
        rays = []
        while len(rays) < 72:
            v = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))
            if .1 < v.length < 1: rays.append(v.normalized())
        memo = {}
        for f in bm.faces:
            mid = f.calc_center_median()
            for l in f.loops:
                key = (tuple(round(c, 3) for c in l.vert.co), tuple(round(c, 1) for c in f.normal))
                if key not in memo:
                    p = l.vert.co.lerp(mid, .12) + f.normal * .006; open_, all_ = 0, 0
                    for r in rays:
                        d = r if r.dot(f.normal) > 0 else -r; w = d.dot(f.normal); all_ += w
                        hit = tree.ray_cast(p, d, reach)[3]
                        if ground and d.z < 0 and p.z / -d.z < reach: hit = min(hit or 9, max(0, p.z) / -d.z)
                        open_ += w * (1 if hit is None else min(1, hit / reach) ** 1.5)
                    memo[key] = open_ / all_ if all_ else 1
                s = 1 - bend * (1 - memo[key]); c = l[self.col]
                # The shade is warm, as light thrown back from plaster is.
                l[self.col] = (c[0] * s, c[1] * s ** 1.05, c[2] * s ** 1.12, 1)
        me = bpy.data.meshes.new(self.name); bm.to_mesh(me); print(self.name, len(me.polygons)); bm.free()
        for p in me.polygons: p.use_smooth = smooth
        me.color_attributes.active_color_index = 0
        o = bpy.data.objects.new(self.name, me); bpy.context.scene.collection.objects.link(o)

rnd = random.Random(5)

p = Piece("house1"); p.room(0, 0, 1, .8, .62); p.door(-.18, -.4, 0, .17, .36)
for u in (.12, .32): p.door(u, -.4, .3, .07, .15)
for u in (-.25, .1): p.door(.5, u, .3, .07, .15, 1, "x")
p.box(.22, .12, .565, .34, .3, .2, WALL, ROOF); p.done()

p = Piece("house2"); p.room(-.2, 0, .6, .9, .84); p.room(.3, .1, .42, .7, .5); p.door(-.2, -.45, 0, .18, .38)
for u in (-.36, -.2, -.04): p.door(u, -.45, .5, .07, .16)
p.door(.3, -.25, 0, .15, .32)
for k in range(5): p.box(.13 + k * .085, -.31, 0, .085, .12, .1 * (k + 1), WALL, n=1)
p.done()

p = Piece("house3")  # about a court
for x, y, w, d, h in ((0, .42, 1.3, .38, .78), (0, -.46, 1.3, .3, .56), (-.5, 0, .3, .62, .62), (.5, 0, .3, .62, .66)): p.room(x, y, w, d, h)
p.arcade((-.34, .2), (.34, .2), .44, 3, .02); p.quad((-.35, -.31, .01), (.35, -.31, .01), (.35, .24, .01), (-.35, .24, .01), STONE, 4, 4)
p.door(-.1, -.61, 0, .2, .4)
for u in (.2, .4, -.4): p.door(u, -.61, .26, .06, .14)
for u in (-.3, 0, .3): p.door(.65, u, .32, .06, .14, 1, "x"); p.door(-.65, u, .32, .06, .14, -1, "x")
p.done()

p = Piece("house4"); p.room(0, 0, .82, .82, .5); p.dome(-.02, .02, .44, .3, .3, WALL, 16, 6); p.door(0, -.41, 0, .18, .36); p.door(.41, .1, .22, .06, .14, 1, "x"); p.done()

p = Piece("house5"); p.room(0, .12, 1.05, .6, .98); p.room(-.2, -.33, .62, .34, .5); p.door(-.2, -.5, 0, .16, .34)
for u in (-.4, -.24, .1, .28, .44): p.door(u, -.18, .64, .07, .17)
for k in range(6): p.box(.16 + k * .06, -.32, .44, .02, .36, .02, WOOD, n=1)
p.box(.31, -.49, 0, .02, .02, .45, WOOD, n=1); p.done()

p = Piece("house6"); p.room(0, 0, .7, 1.05, .56); p.room(0, .3, .7, .45, .8); p.door(0, -.525, 0, .17, .36)
for u in (-.3, 0, .3): p.door(.35, u, .3, .06, .14, 1, "x")
p.done()

# The congregational mosque of the time: a walled court, arcades all round, and a deep hall. Size 1 is its whole width.
p = Piece("mosque"); h = .16
p.quad((-.5, -.5, .004), (.5, -.5, .004), (.5, .5, .004), (-.5, .5, .004), STONE, 16, 16)
for a, b in (((-.5, -.5), (.5, -.5)), ((.5, -.5), (.5, .5)), ((.5, .5), (-.5, .5)), ((-.5, .5), (-.5, -.5))):
    A, B = Vector((*a, 0)), Vector((*b, 0)); m = (A + B) / 2; along = abs(a[0] - b[0]) > .1
    p.box(m.x, m.y, 0, 1.02 if along else .02, .02 if along else 1.02, h * 1.12, WALL, n=8)
for k in range(5):
    y = .46 - k * .1; p.arcade((-.49, y - .09), (.49, y - .09), h * .95, 15, .012)
    p.box(0, y - .04, h * .95, .98, .098, .012, ROOF if k % 2 else WALL, n=5)
p.box(0, .2, h * .95, .1, .5, .03, WALL, n=3); p.drum(0, .43, h, .055, .055, .035, WALL, 14); p.dome(0, .43, h + .035, .052, .05, STONE, 16, 6)
p.arcade((-.41, -.41), (.41, -.41), h * .85, 12, .012); p.box(0, -.45, h * .85, .98, .09, .012, ROOF, n=5)
for s in (-1, 1): p.arcade((s * .41, -.41 if s > 0 else .02), (s * .41, .02 if s > 0 else -.41), h * .85, 6, .012); p.box(s * .45, -.2, h * .85, .09, .44, .012, ROOF, n=4)
p.box(0, -.16, 0, .06, .06, .03, WALL, n=1); p.door(0, -.51, 0, .05, .11); p.door(.51, -.2, 0, .04, .09, 1, "x"); p.door(-.51, -.2, 0, .04, .09, -1, "x"); p.done(reach=.16)

# The palace of the green dome, with a great arch on each side.
p = Piece("palace"); p.room(0, 0, 1, 1, .42, rim=.03)
for s in (-1, 1):
    p.box(0, s * .47, 0, .34, .1, .56, WALL, n=3); p.box(s * .47, 0, 0, .1, .34, .56, WALL, n=3)
    p.door(0, s * .52, 0, .2, .44, s); p.door(s * .52, 0, 0, .2, .44, s, "x")
    for u in (-.36, -.26, .26, .36): p.door(u, s * .5, .1, .05, .2, s); p.door(s * .5, u, .1, .05, .2, s, "x")
p.box(0, 0, .36, .44, .44, .3, WALL, n=3); p.drum(0, 0, .66, .2, .2, .1, STONE, 20); p.dome(0, 0, .76, .2, .3, DOME); p.done(reach=.5)

p = Piece("hall"); p.room(0, 0, 1, .6, .36, rim=.03); p.arcade((-.4, -.32), (.4, -.32), .3, 7, .03); p.room(0, .08, .4, .36, .5, rim=.03); p.done(reach=.4)

# A citadel on its mound: battered walls with half-round buttresses.
p = Piece("citadel"); p.drum(0, 0, 0, .62, .5, .24, ROCK, 40, ROOF, 5)
for i in range(22):
    a = i / 22 * math.tau; b = (i + 1) / 22 * math.tau; P = lambda t, r, z: (math.cos(t) * r, math.sin(t) * r, z)
    p.quad(P(a, .49, .2), P(b, .49, .2), P(b, .455, .46), P(a, .455, .46), WALL, 2, 3); p.quad(P(b, .425, .24), P(a, .425, .24), P(a, .43, .46), P(b, .43, .46), WALL); p.quad(P(a, .455, .46), P(b, .455, .46), P(b, .43, .46), P(a, .43, .46), STONE)
    p.drum(*P(a, .48, .16), .045, .03, .33, WALL, 9)
for x, y, w, d, h in ((-.1, .12, .3, .22, .34), (.18, .1, .2, .3, .27), (.02, -.16, .34, .16, .2), (-.24, -.08, .12, .2, .24)): p.room(x, y, w, d, h, .24, rim=.014)
p.dome(.18, .16, .5, .07, .07, STONE, 14, 5)
for s in (-1, 1): p.drum(s * .1, -.52, 0, .07, .055, .5, WALL, 12)
p.box(0, -.5, 0, .16, .1, .42, WALL, n=3); p.door(0, -.55, .02, .09, .24); p.done(reach=.4)

p = Piece("wall"); p.box(0, 0, 0, 1, .32, 1, WALL, ROOF, 3)
for k in range(5): p.box(-.4 + k * .2, -.12, 1, .11, .08, .16, STONE, n=1)
p.done(reach=1.2)
p = Piece("tower"); p.drum(0, 0, 0, .5, .42, 1.1, WALL, 14, ROOF, 4)
for i in range(8): p.box(math.cos(i / 8 * math.tau) * .36, math.sin(i / 8 * math.tau) * .36, 1.1, .13, .13, .14, STONE, n=1)
p.done(reach=1.2)
p = Piece("gate")
for s in (-1, 1): p.box(s * .36, 0, 0, .3, .5, 1.25, WALL, ROOF, 3)
p.box(0, 0, .82, .44, .42, .34, WALL, ROOF, 2); p.door(0, -.15, 0, .4, .86)
for s in (-1, 1):
    for k in range(3): p.box(s * .36 + (k - 1) * .11, -.21, 1.25, .07, .06, .1, STONE, n=1)
p.done(reach=.9)

def crown(name, blobs, trunk, color, seed):
    p = Piece(name); p.drum(0, 0, 0, .035, .022, trunk, TRUNK, 6, rows=1)
    for x, y, z, r, flat in blobs:
        b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=2, radius=1)
        for f in b.faces:
            q = []
            for v in f.verts:
                n = v.co.normalized(); k = r * (1 + .34 * noise.noise(n * 2.3 + Vector((seed, x * 9, z * 5)))); q.append((x + n.x * k, y + n.y * k, z + n.z * k * flat))
            p.face(q, color)
        b.free()
    p.done(reach=.5, bend=.6)
crown("tree1", [(0, 0, .62, .27, .8), (.18, .06, .52, .2, .8), (-.17, -.05, .54, .21, .8), (.03, -.17, .5, .18, .8)], .5, LEAF, 1)
crown("tree2", [(0, 0, .5, .24, .72), (.16, -.08, .44, .17, .75), (-.14, .1, .46, .19, .7)], .4, OLIVE, 4)
crown("tree3", [(0, 0, .55, .12, 3.4)], .2, LEAF, 7)
p = Piece("palm"); p.drum(0, 0, 0, .035, .024, .72, TRUNK, 6, rows=2)
for i in range(13):
    a = i / 13 * math.tau * 1.0 + rnd.uniform(-.1, .1); lift = rnd.uniform(.05, .22); L = rnd.uniform(.3, .38); side = Vector((-math.sin(a), math.cos(a), 0)) * .045
    pts = [Vector((math.cos(a) * L * t, math.sin(a) * L * t, .72 + lift * math.sin(t * 2.3) * 1.2 - .2 * t * t)) for t in (0, .35, .7, 1)]
    for (u, v), (w0, w1) in zip(zip(pts, pts[1:]), ((.3, 1), (1, .8), (.8, .05))):
        q = [u - side * w0, u + side * w0, v + side * w1, v - side * w1]; p.face(q, LEAF); p.face([c - Vector((0, 0, .004)) for c in q[::-1]], LEAF)
p.done(reach=.4)

# ---- what the records give to one city or to a few. Heights and widths follow published measures where a source gives them (lib/rijal/cities.json).
BRICK, BAND, BLUE, LEAD, HONEY = lin("#ecdcc2"), lin("#d3bd98"), lin("#84a8a8"), lin("#b9bcb6"), lin("#d2b06e")

def gable(p, x0, x1, y0, y1, z, h, color, along="x"):
    """A roof of two slopes. The ridge runs along x or y."""
    if along == "x":
        m = (y0 + y1) / 2; n = max(1, round((x1 - x0) / .12))
        p.quad((x0, y0, z), (x1, y0, z), (x1, m, z + h), (x0, m, z + h), color, n, 1); p.quad((x1, y1, z), (x0, y1, z), (x0, m, z + h), (x1, m, z + h), color, n, 1)
        p.face([(x0, y1, z), (x0, y0, z), (x0, m, z + h)], WALL); p.face([(x1, y0, z), (x1, y1, z), (x1, m, z + h)], WALL)
    else:
        m = (x0 + x1) / 2; n = max(1, round((y1 - y0) / .12))
        p.quad((x1, y0, z), (x1, y1, z), (m, y1, z + h), (m, y0, z + h), color, n, 1); p.quad((x0, y1, z), (x0, y0, z), (m, y0, z + h), (m, y1, z + h), color, n, 1)
        p.face([(x0, y0, z), (x1, y0, z), (m, y0, z + h)], WALL); p.face([(x1, y1, z), (x0, y1, z), (m, y1, z + h)], WALL)
def court(p, x0, x1, y0, y1, h, color=WALL, n=5, thick=.018):
    """Four plain walls about an open ground."""
    p.quad((x0, y0, .004), (x1, y0, .004), (x1, y1, .004), (x0, y1, .004), STONE, 6, 6)
    for x, y, w, d in (((x0 + x1) / 2, y0, x1 - x0 + thick, thick), ((x0 + x1) / 2, y1, x1 - x0 + thick, thick), (x0, (y0 + y1) / 2, thick, y1 - y0), (x1, (y0 + y1) / 2, thick, y1 - y0)): p.box(x, y, 0, w, d, h, color, n=n)

# The mosque of Damascus: the old outer wall, a court with halls on three sides, three aisles under long roofs, and a higher nave across them with the dome.
p = Piece("umayyad"); court(p, -.5, .5, -.32, .32, .12)
for k in range(3): gable(p, -.49, .49, -.31 + k * .08, -.23 + k * .08, .12, .035, LEAD)
p.arcade((-.49, -.066), (.49, -.066), .12, 17, .012)
p.box(0, -.19, 0, .13, .26, .165, WALL, n=3); gable(p, -.065, .065, -.32, -.055, .165, .045, LEAD, "y"); p.box(0, -.19, .15, .12, .12, .075, WALL, n=2); p.drum(0, -.19, .22, .056, .056, .035, WALL, 12, rows=1); p.dome(0, -.19, .255, .054, .06, LEAD, 16, 6)
p.arcade((.41, .24), (-.41, .24), .1, 14, .012); p.box(0, .28, .1, .98, .08, .012, ROOF, n=5)
for s in (-1, 1): p.arcade((s * .42, -.05 if s < 0 else .24), (s * .42, .24 if s < 0 else -.05), .1, 5, .012); p.box(s * .46, .1, .1, .08, .3, .012, ROOF, n=3); p.box(s * .47, -.29, 0, .06, .06, .2, WALL, n=2)
p.door(0, .33, 0, .05, .09, 1); p.door(-.51, .0, 0, .05, .09, -1, "x"); p.door(.51, .0, 0, .05, .09, 1, "x"); p.done(reach=.16)

# A walled court with one gate and nothing said of what stood in it.
p = Piece("enclosure"); court(p, -.5, .5, -.32, .32, .1)
for x in (-.48, .48):
    for y in (-.3, .3): p.box(x, y, 0, .07, .07, .15, WALL, n=2)
p.box(.5, 0, 0, .05, .13, .15, WALL, n=2); p.door(.527, 0, 0, .06, .11, 1, "x"); p.done(reach=.2)

# Jerusalem: the walled ground, the raised platform in it with its stairs, the octagon of the Rock, and the southern mosque.
p = Piece("esplanade"); court(p, -.31, .31, -.5, .5, .045, STONE, 6)
p.box(-.02, .06, 0, .3, .36, .036, STONE, n=6)
for x, y, w, d in ((-.02, -.135, .07, .03), (-.02, .255, .07, .03), (-.185, .06, .03, .07), (.145, .06, .03, .07)): p.box(x, y, 0, w, d, .02, STONE, n=1)
p.done(reach=.12)
# Gilded until the dome fell in 407, then of lead.
for name, top in (("rock", HONEY), ("rock-lead", LEAD)):
    p = Piece(name); p.drum(0, 0, 0, .5, .5, .3, STONE, 8, LEAD, 3)
    for i in range(8):
        a = (i + .5) / 8 * math.tau; q = lambda u, z, r=.468: (math.cos(a) * r - math.sin(a) * u, math.sin(a) * r + math.cos(a) * u, z)
        for u, w in ((-.13, .035), (-.065, .02), (0, .03), (.065, .02), (.13, .035)): p.face([q(u - w * .7, .06), q(u + w * .7, .06), q(u + w * .7, .19), q(u, .23), q(u - w * .7, .19)], DARK)
    p.drum(0, 0, .3, .25, .25, .16, BLUE, 20, rows=2); p.dome(0, 0, .46, .26, .32, top, 24, 9); p.done(reach=.4, bend=.45)
p = Piece("aqsa"); p.box(0, 0, 0, .8, 1, .2, STONE, ROOF, 4); p.arcade((.38, .53), (-.38, .53), .19, 7, .03)
p.box(0, 0, .19, .26, 1, .06, WALL, n=3); gable(p, -.13, .13, -.5, .5, .25, .09, LEAD, "y")
for s in (-1, 1): gable(p, s * .27 - .1, s * .27 + .1, -.5, .5, .2, .05, LEAD, "y")
p.drum(0, -.3, .27, .13, .13, .1, STONE, 14, rows=1); p.dome(0, -.3, .37, .13, .15, LEAD, 16, 6); p.done(reach=.3)

# Cordoba: a hall of many aisles, each under a roof of its own. Made longer as the hall was.
p = Piece("aisles"); p.box(0, 0, 0, 1, 1, .13, WALL, n=5)
for k in range(11): gable(p, -.49 + k * .98 / 11, -.49 + (k + 1) * .98 / 11, -.49, .49, .13, .045, TILE, "y")
for s in (-1, 1):
    for k in range(8): p.box(s * .51, -.44 + k * .125, 0, .025, .035, .15, WALL, n=1)
for k in range(9): p.box(-.44 + k * .11, -.51, 0, .035, .025, .15, WALL, n=1)
p.done(reach=.16)
p = Piece("yard"); court(p, -.5, .5, -.3, .3, .11)
p.arcade((.42, .22), (-.42, .22), .09, 13, .012); p.box(0, .26, .09, .98, .08, .012, TILE, n=4)
for s in (-1, 1): p.arcade((s * .43, -.29 if s < 0 else .22), (s * .43, .22 if s < 0 else -.29), .09, 7, .012); p.box(s * .465, -.03, .09, .07, .5, .012, TILE, n=3)
p.done(reach=.16)

# Samarra: the longest mosque of its age, in a wall of round towers, and the tower with the way up outside it.
p = Piece("towered"); court(p, -.5, .5, -.325, .325, .085, BRICK, 8, .022)
for k in range(13):
    for s in (-1, 1): p.drum(-.5 + k / 12, s * .335, 0, .021, .018, .1, BRICK, 7, rows=1)
for k in range(1, 8):
    for s in (-1, 1): p.drum(s * .51, -.325 + k * .65 / 8, 0, .021, .018, .1, BRICK, 7, rows=1)
for x, y, w, d in ((.36, 0, .26, .63), (-.44, 0, .1, .63), (-.08, -.255, .62, .13), (-.08, .255, .62, .13)): p.box(x, y, 0, w, d, .07, BRICK, ROOF, 4)
p.arcade((.225, .19), (.225, -.19), .068, 9, .012, BRICK); p.done(reach=.14)
p = Piece("spiral"); p.box(0, 0, 0, .64, .64, .06, BRICK, n=3); T, S = 5, 26; N = T * S
R = lambda k: .3 - .235 * min(1, max(0, k) / N); H = lambda k: .06 + .84 * max(0, k) / N; at_ = lambda k, r, z: (math.cos(k / S * math.tau) * r, math.sin(k / S * math.tau) * r, z)
for k in range(N + S):
    if k < N: p.face([at_(k, R(k), H(k)), at_(k + 1, R(k + 1), H(k + 1)), at_(k + 1, R(k + 1 + S), H(k + 1)), at_(k, R(k + S), H(k))], BAND)
    lo = [H(k - S), H(k + 1 - S)]; hi = [H(min(k, N)), H(min(k + 1, N))]
    if hi[0] - lo[0] > 1e-3 or hi[1] - lo[1] > 1e-3: p.quad(at_(k, R(k), lo[0]), at_(k + 1, R(k + 1), lo[1]), at_(k + 1, R(k + 1), hi[1]), at_(k, R(k), hi[0]), BRICK)
p.drum(0, 0, .9, .062, .056, .1, BRICK, 12, ROOF, 1); p.done(reach=.2, bend=.8)

# Towers for the call: three squares one on another (Qayrawan), a tall square shaft with a lantern (the west, and Syria), a round shaft of banded brick (the east).
p = Piece("minaret3")
for w, z, h in ((.34, 0, .6), (.25, .6, .17), (.17, .77, .13)):
    p.box(0, 0, z, w, w, h, WALL, n=3)
    for i in range(4): p.box((i % 2 * 2 - 1) * w * .44, (i // 2 * 2 - 1) * w * .44, z + h, w * .13, w * .13, .025, STONE, n=1)
p.dome(0, 0, .9, .075, .1, STONE, 14, 5); p.door(0, -.17, 0, .07, .13)
for z in (.22, .36, .48): p.door(0, -.17, z, .035, .06)
for u in (-.06, 0, .06): p.door(u, -.125, .63, .035, .09)
p.done(reach=.25)
p = Piece("minaret4"); p.box(0, 0, 0, .19, .19, .78, WALL, n=5); p.box(0, 0, .8, .1, .1, .12, WALL, n=2); p.dome(0, 0, .92, .05, .06, STONE, 12, 5); p.box(0, 0, .78, .205, .205, .02, STONE, n=1)
for s in (-1, 1):
    for z in (.2, .38, .56):
        for u in (-.04, .04): p.door(u, s * .095, z, .045, .12, s, color=BAND); p.door(s * .095, u, z, .045, .12, s, "x", BAND)
    p.door(0, s * .05, .82, .05, .08, s); p.door(s * .05, 0, .82, .05, .08, s, "x")
p.door(0, -.095, 0, .05, .11); p.done(reach=.25)
p = Piece("minaretr"); p.box(0, 0, 0, .22, .22, .08, BRICK, n=2)
for k in range(9): z0 = .08 + k * .08; r0, r1 = .098 - k * .0036, .098 - (k + 1) * .0036; p.drum(0, 0, z0, r0, r1, .064, BRICK, 16, rows=1); p.drum(0, 0, z0 + .064, r1 + .005, r1 + .005, .016, BAND, 16, rows=1)
p.drum(0, 0, .8, .066, .092, .04, BAND, 16, rows=1); p.drum(0, 0, .84, .078, .076, .09, BRICK, 16, BRICK, 1)
for i in range(8): a = i / 8 * math.tau; q = lambda u, z: (math.cos(a) * .08 - math.sin(a) * u, math.sin(a) * .08 + math.cos(a) * u, z); p.face([q(-.016, .85), q(.016, .85), q(.016, .9), q(0, .915), q(-.016, .9)], DARK)
p.drum(0, 0, .93, .08, .02, .06, BRICK, 16, rows=1); p.done(reach=.25)

# Isfahan as the Saljuqs left it: a court with a great porch on each side, and a dome at either end.
p = Piece("porches"); court(p, -.5, .5, -.5, .5, .1, BRICK, 5)
for x, y, w, d in ((.36, 0, .27, .98), (-.36, 0, .27, .98), (0, .37, .46, .25), (0, -.37, .46, .25)): p.box(x, y, 0, w, d, .1, BRICK, ROOF, 5)
for s in (-1, 1):
    p.box(0, s * .27, 0, .15, .06, .19, BRICK, n=3); p.door(0, s * .24, 0, .1, .16, -s); p.box(s * .245, 0, 0, .06, .15, .19, BRICK, n=3); p.door(s * .215, 0, 0, .1, .16, -s, "x")
    for u in (-.17, -.12, .12, .17): p.door(u, s * .245, 0, .035, .075, -s); p.door(s * .225, u, 0, .035, .075, -s, "x")
p.box(0, -.4, .08, .17, .17, .08, BRICK, n=2); p.drum(0, -.4, .16, .078, .078, .04, BRICK, 16, rows=1); p.dome(0, -.4, .2, .078, .1, BRICK, 18, 7)
p.box(0, .43, .08, .11, .11, .06, BRICK, n=2); p.drum(0, .43, .14, .052, .052, .03, BRICK, 14, rows=1); p.dome(0, .43, .17, .052, .07, BRICK, 16, 6); p.done(reach=.16)

# The tomb of Sanjar: a cube, a gallery, and the blue dome.
p = Piece("tomb"); p.box(0, 0, 0, .8, .8, .5, BRICK, n=4); p.box(0, 0, .5, .68, .68, .13, BRICK, n=3); p.drum(0, 0, .63, .32, .31, .07, BRICK, 20, rows=1); p.dome(0, 0, .7, .31, .36, BLUE, 22, 8); p.door(0, -.4, 0, .2, .36)
for s in (-1, 1):
    for u in (-.24, -.12, 0, .12, .24): p.door(u, s * .34, .52, .07, .1, s); p.door(s * .34, u, .52, .07, .1, s, "x")
p.done(reach=.4)

# Alexandria: the lighthouse, square, then eight-sided, then round.
p = Piece("pharos"); p.box(0, 0, 0, .56, .56, .05, STONE, n=3)
for i in range(4):
    a, b = i * math.pi / 2 + math.pi / 4, i * math.pi / 2 + 3 * math.pi / 4; c = lambda t, r, z: (math.cos(t) * r * 1.414, math.sin(t) * r * 1.414, z)
    p.quad(c(a, .15, .05), c(b, .15, .05), c(b, .122, .54), c(a, .122, .54), STONE, 3, 5)
p.box(0, 0, .54, .27, .27, .02, STONE, n=2); p.drum(0, 0, .56, .09, .078, .25, STONE, 8, STONE, 3); p.drum(0, 0, .81, .05, .045, .12, STONE, 14, rows=1); p.dome(0, 0, .93, .05, .06, STONE, 14, 5)
p.door(0, -.152, .05, .05, .1)
for z in (.2, .3, .4): p.door(0, -.148, z, .02, .045)
p.done(reach=.3)

# A mound of many towns one on another. Natural hills are real ground: see town_hills.py.
def mound(name, h, flat, seed, cut, M=16, N=132):
    p = Piece(name); V, C = {}, {}; pale, rust, deep = lin("#f0e8dc"), lin("#cfb29d"), lin("#ad9584")
    def ridged(v):
        # Sharp crests between round gullies, as rain cuts them.
        return sum((1 - abs(noise.noise(v * f + Vector((seed, f, 0))) * 2)) * w for f, w in ((5, .5), (11, .3), (23, .2)))
    for j in range(M + 1):
        for i in range(N):
            a = i / N * math.tau; t = j / M; e = Vector((math.cos(a), math.sin(a), 0)); k = min(1, max(0, (t * .62 - flat) / (.62 - flat))); steep = math.sin(k * math.pi) ** .7
            g = ridged(e * 1.6 + Vector((0, 0, k * .35))); r = t * .62 * (1 + .1 * noise.noise(e * 1.4 + Vector((seed, 0, 0)))) + (g - .62) * cut * steep
            step_ = .035 * math.sin(k * 19 + g * 4) * steep; V[i, j] = Vector((e.x * r, e.y * r, h * max(0, 1 - k ** 1.25 * (1.2 - .2 * k) + step_) - (.03 if j == M else 0)))
            s = min(1, max(0, (.78 - g) * 2.1)) * steep; C[i, j] = tuple(x + (y - x) * .42 * steep + (z - x) * min(.5, cut * 3.4) * s for x, y, z in zip(pale, rust, deep))
    for j in range(M):
        for i in range(N):
            ks = [(i, j), (i, j + 1), ((i + 1) % N, j + 1), ((i + 1) % N, j)]
            if j == 0: ks = ks[:3]
            f = p.face([V[k] for k in ks], pale)
            for l, k in zip(f.loops, ks): l[p.col] = (*C[k], 1)
    p.done(reach=.16, bend=.55, smooth=True)
mound("tell", .3, .36, 3, .19); mound("tellstone", .3, .4, 9, .02, 8, 72)

# A mound that nobody keeps: uneven, worn low, with no path or wall to hold its edge.
p = Piece("tellbare"); M, N, V, C = 26, 84, {}, {}
for j in range(M + 1):
    for i in range(N):
        a = i / N * math.tau; t = j / M; e = Vector((math.cos(a), math.sin(a), 0)); q = e * (t * .62 * (1 + .16 * noise.noise(e * 1.3 + Vector((4, 0, 0)))))
        f = [abs(noise.noise(q * w + Vector((w, 3, 1)))) for w in (4, 9, 19)]; rough = f[0] * .5 + f[1] * .32 + f[2] * .2; fall = 1 - min(1, max(0, (t - .34) / .66)); fall = fall * fall * (3 - 2 * fall)
        V[i, j] = Vector((q.x, q.y, .3 * fall * (.72 + rough * 1.1) - (.02 if j == M else 0))); g = min(1, max(0, .5 - rough * 2.2)) * min(1, fall * 3) * (1 if t > .05 else .5)
        C[i, j] = tuple(x + (y - x) * (g * .9 + .12) for x, y in zip(lin("#f0e8dc"), lin("#b99a84")))
for j in range(M):
    for i in range(N):
        ks = [(i, j), (i, j + 1), ((i + 1) % N, j + 1), ((i + 1) % N, j)]
        if j == 0: ks = ks[:3]
        for l, k in zip(p.face([V[k] for k in ks], ROCK).loops, ks): l[p.col] = (*C[k], 1)
p.done(reach=.12, bend=.6, smooth=True)

# Houses of other lands. San'a: a stone foot, storeys of brick, white lines of gypsum. Misr: brick blocks of many storeys. The west: tiled roofs that slope into the court.
def storeys(p, x, y, w, d, foot, floors, step, bands):
    top = foot + floors * step; p.box(x, y, 0, w, d, foot, ROCK if bands else BRICK, n=2); p.box(x, y, foot, w * .97, d * .97, top - foot - .1, BRICK, n=3); p.room(x, y, w * .97, d * .97, .1, top - .1, rim=.04)
    for k in range(floors):
        z = foot + k * step
        if bands: p.box(x, y, z - .012, w * .995, d * .995, .03, STONE, n=1)
        for s in (-1, 1):
            for u in ((-.28, 0, .28) if k % 2 else (-.2, .2)):
                for ax in ("y", "x"):
                    X, Y = (x + u * w, y + s * d * .485) if ax == "y" else (x + s * w * .485, y + u * d); e = .004 * s
                    if bands: p.door(X, Y, z + .05, .15, .21, s, ax, STONE); p.door(X + (e if ax == "x" else 0), Y + (e if ax == "y" else 0), z + .06, .085, .15, s, ax)
                    else: p.door(X, Y, z + .06, .07, .15, s, ax)
p = Piece("house7"); storeys(p, 0, 0, .72, .72, .42, 5, .3, True); p.box(.12, .12, 1.88, .34, .34, .2, BRICK, ROOF, 1); p.door(0, -.36, 0, .16, .32); p.done(reach=.7)
p = Piece("house8"); storeys(p, -.12, 0, .6, .7, .4, 4, .3, True); storeys(p, .32, .06, .34, .5, .36, 2, .3, True); p.door(-.12, -.35, 0, .15, .3); p.done(reach=.7)
p = Piece("house9"); storeys(p, 0, 0, .95, .85, .3, 4, .28, False); p.room(.18, .12, .4, .4, .24, 1.4); p.door(-.1, -.425, 0, .16, .28); p.done(reach=.7)
p = Piece("house10"); p.quad((-.3, -.3, .01), (.3, -.3, .01), (.3, .3, .01), (-.3, .3, .01), STONE, 2, 2)
for i in range(4):
    c, s = [(1, 0), (0, 1), (-1, 0), (0, -1)][i]; q = lambda u, v, z: (u * c - v * s, u * s + v * c, z); hi, lo = .6, .42
    p.quad(q(-.55, -.55, 0), q(.55, -.55, 0), q(.55, -.55, hi), q(-.55, -.55, hi), WALL, 3, 2); p.quad(q(.27, -.27, 0), q(-.27, -.27, 0), q(-.27, -.27, lo), q(.27, -.27, lo), WALL, 2, 2)
    p.quad(q(-.58, -.58, hi), q(.58, -.58, hi), q(.24, -.24, lo - .02), q(-.24, -.24, lo - .02), TILE, 3, 2)
p.door(-.1, -.55, 0, .18, .36); p.door(.28, -.55, .3, .07, .13); p.done()

# A porch of five arches, for the sides of great courts; a bay of a stone bridge; a length of a bridge on boats; a wheel that lifts water.
p = Piece("porch"); p.arcade((-.5, -.08), (.5, -.08), .19, 5, .02); p.box(0, .02, .19, 1, .2, .02, ROOF, n=3); p.box(0, .11, 0, 1, .02, .19, WALL, n=3); p.done(reach=.25)
p = Piece("wallbridge"); p.arcade((-.5, -.17), (.5, -.17), .3, 2, .34); p.box(0, 0, .3, 1, .36, .03, ROOF, n=2)
for s in (-1, 1): p.box(0, s * .17, .33, 1, .03, .05, STONE, n=1)
p.done(reach=.4)
p = Piece("wallboats")
for x in (-.33, 0, .33): p.box(x, 0, 0, .15, .5, .07, WOOD, n=1); p.box(x, 0, 0, .09, .7, .06, WOOD, n=1)
p.box(0, 0, .08, 1, .2, .025, ROOF, n=2); p.done(reach=.4)
p = Piece("wheel"); n = 20; W = lambda a, r, y: (math.cos(a) * r, y, .46 + math.sin(a) * r)
for i in range(n):
    a, b = i / n * math.tau, (i + 1) / n * math.tau
    p.face([W(a, .42, -.04), W(a, .5, -.04), W(b, .5, -.04), W(b, .42, -.04)], WOOD); p.face([W(b, .42, .04), W(b, .5, .04), W(a, .5, .04), W(a, .42, .04)], WOOD); p.face([W(a, .5, -.04), W(a, .5, .04), W(b, .5, .04), W(b, .5, -.04)], WOOD)
for i in range(8):
    a = i / 8 * math.pi; d = Vector((math.cos(a), 0, math.sin(a))) * .46; e = Vector((-math.sin(a), 0, math.cos(a))) * .014; m = Vector((0, 0, .46)); f = [m - d - e, m + d - e, m + d + e, m - d + e]
    p.face([q + Vector((0, -.02, 0)) for q in f], WOOD); p.face([q + Vector((0, .02, 0)) for q in f[::-1]], WOOD)
for s in (-1, 1): p.box(0, s * .12, 0, .16, .06, .5, STONE, n=2)
p.done(reach=.3)

# The file: for each piece its corners (position in 1/8192 of its size, colour with square-root steps) and their order.
import json, struct
import numpy as np
table, blob = {}, b""
for o in bpy.context.scene.collection.objects:
    me = o.data; seen, order, pos, col = {}, [], [], []; paint = [c.color[:3] for c in me.color_attributes[0].data]; spot = lambda l: tuple(round(v, 4) for v in me.vertices[l.vertex_index].co)
    if me.polygons[0].use_smooth:
        # Rounded land needs one colour to a corner, and is a third of the size for it.
        mean = {}
        for l, c in zip(me.loops, paint): mean.setdefault(spot(l), []).append(c)
        mean = {k: [sum(v) / len(v) for v in zip(*c)] for k, c in mean.items()}; paint = [mean[spot(l)] for l in me.loops]
    for l, c in zip(me.loops, paint):
        x, y, z = spot(l); key = (x, z, round(-y, 4), *(round(255 * max(0, min(1, v)) ** .5) for v in c[:3]))
        if key not in seen: seen[key] = len(seen); pos.append(key[:3]); col.append((*key[3:], 255))
        order.append(seen[key])
    P = np.array(pos, np.float32); size = float(np.abs(P).max())
    parts = [np.round(P / size * 8192).astype("<i2").tobytes(), np.array(col, np.uint8).tobytes(), np.array(order, "<u2").tobytes()]
    table[o.name] = [len(blob), len(pos), len(order), size]
    for part in parts: blob += part + b"\0" * (-len(part) % 4)
if len(sys.argv) > sys.argv.index("--") + 2:
    land = open(sys.argv[sys.argv.index("--") + 2], "rb").read(); n = struct.unpack("<I", land[:4])[0]
    for name, (at, *rest) in json.loads(land[4:4 + n]).items(): table["hills:" + name] = [len(blob) + at, *rest]
    blob += land[4 + n:]
head = json.dumps(table, separators=(",", ":")).encode(); head += b" " * (-len(head) % 4)
open(out, "wb").write(struct.pack("<I", len(head)) + head + blob)
print("kit", len(blob), {k: v[2] // 3 for k, v in table.items()})
