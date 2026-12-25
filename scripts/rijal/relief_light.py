"""Lights the heights in Blender: white clay, one low sun, a cool sky. Path traced, so shadows and hollows are real.

usage: blender -b --factory-startup -P relief_light.py -- <work folder> <name>...
Reads <name>.npz, writes <name>-light.png (16 bit, linear).
"""
import math, sys
from pathlib import Path
import bpy
import numpy as np

work, names = Path(sys.argv[sys.argv.index("--") + 1]), sys.argv[sys.argv.index("--") + 2:]
RAISE = {2: 0.0062, 8: 0.0170}  # sheet pixels per metre, by sheet scale

prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for d in prefs.devices: d.use = d.type == "OPTIX"

def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    for m in list(bpy.data.meshes): bpy.data.meshes.remove(m)

scene = bpy.context.scene
scene.render.engine = "CYCLES"
c = scene.cycles
c.device, c.samples, c.use_denoising, c.denoiser, c.max_bounces, c.diffuse_bounces = "GPU", 96, True, "OPENIMAGEDENOISE", 4, 3
c.denoising_use_gpu = True
scene.view_settings.view_transform = "Raw"
scene.render.image_settings.file_format, scene.render.image_settings.color_depth = "PNG", "16"
scene.render.film_transparent = False
world = bpy.data.worlds.new("sky"); scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background") or world.node_tree.nodes.new("ShaderNodeBackground")
bg.inputs[0].default_value, bg.inputs[1].default_value = (0.62, 0.74, 0.92, 1), 0.42

clay = bpy.data.materials.new("clay"); clay.use_nodes = True
clay.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.78, .78, .78, 1)
clay.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
clay.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0

def light(z, x0, x1, y0, y1, file, pad):
    """Renders rows y0..y1, columns x0..x1 of z, with `pad` more around it to throw shadows."""
    if file.exists(): return  # delete a light file to make it again
    clear()
    a, b, l, r = max(0, y0 - pad), min(z.shape[0], y1 + pad), max(0, x0 - pad), min(z.shape[1], x1 + pad)
    part = z[a:b, l:r]; h, w = part.shape
    yy, xx = np.mgrid[a:b, l:r].astype(np.float32)
    co = np.stack([xx + .5, -(yy + .5), part], -1).reshape(-1, 3).astype(np.float32)
    i = (np.arange(h - 1)[:, None] * w + np.arange(w - 1)[None]).ravel().astype(np.int32)
    quads = np.stack([i, i + w, i + w + 1, i + 1], 1).ravel()
    me = bpy.data.meshes.new("land")
    me.vertices.add(len(co)); me.vertices.foreach_set("co", co.ravel())
    me.loops.add(len(quads)); me.loops.foreach_set("vertex_index", quads)
    me.polygons.add(len(i)); me.polygons.foreach_set("loop_start", np.arange(0, len(quads), 4, dtype=np.int32))
    me.update(calc_edges=True); me.shade_smooth()
    me.materials.append(clay)
    scene.collection.objects.link(bpy.data.objects.new("land", me))
    sun = bpy.data.lights.new("sun", "SUN"); sun.energy, sun.angle, sun.color = 3.4, math.radians(3.5), (1, .90, .76)
    s = bpy.data.objects.new("sun", sun); scene.collection.objects.link(s)
    s.rotation_euler = (math.radians(58), 0, math.radians(180 + 45))  # from the north-west, 32 degrees up
    cam = bpy.data.cameras.new("cam"); cam.type, cam.ortho_scale, cam.clip_end = "ORTHO", max(x1 - x0, y1 - y0), 5000
    o = bpy.data.objects.new("cam", cam); o.location = ((x0 + x1) / 2, -(y0 + y1) / 2, 1500)
    scene.collection.objects.link(o); scene.camera = o
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = x1 - x0, y1 - y0, 100
    scene.render.filepath = str(file)
    bpy.ops.render.render(write_still=True)

for name in names:
    d = np.load(work / f"{name}.npz")
    z, k = d["z"], int(d["box"][4])
    z = z * RAISE[k]
    H, W = z.shape
    if name == "base":
        for n in range(4):
            for m in range(2):
                light(z, n * W // 4, (n + 1) * W // 4, m * H // 2, (m + 1) * H // 2, work / f"base-light-{n}-{m}.png", 90)
    else:
        light(z, 0, W, 0, H, work / f"{name}-light.png", 0)
    print("lit", name, flush=True)
