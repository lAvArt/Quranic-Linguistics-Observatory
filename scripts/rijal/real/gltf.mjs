/** Reads the parts of a glTF file that the plant and rock scripts need: corners, normals, picture places and order, moved to where their node stands. */
import fs from "node:fs";
import path from "node:path";

const KIND = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export function readGltf(folder) {
  const id = path.basename(folder), doc = JSON.parse(fs.readFileSync(path.join(folder, `${id}.gltf`), "utf8"));
  const bins = doc.buffers.map((b) => { const f = fs.readFileSync(path.join(folder, path.basename(b.uri))); return f.buffer.slice(f.byteOffset, f.byteOffset + f.length); });
  const read = (i) => {
    const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], Kind = KIND[a.componentType], n = SIZE[a.type], from = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), wide = Kind.BYTES_PER_ELEMENT;
    if (!v.byteStride || v.byteStride === n * wide) return new Kind(bins[v.buffer], from, a.count * n);
    const out = new Kind(a.count * n), view = new Uint8Array(bins[v.buffer]), to = new Uint8Array(out.buffer);
    for (let k = 0; k < a.count; k++) to.set(view.subarray(from + k * v.byteStride, from + k * v.byteStride + n * wide), k * n * wide);
    return out;
  };
  const out = [];
  for (const node of doc.nodes) {
    if (node.mesh === undefined) continue;
    const s = node.scale ?? [1, 1, 1], [qx, qy, qz, qw] = node.rotation ?? [0, 0, 0, 1];
    // The place of the node is left out: each plant stands on its own root.
    const turn = ([x, y, z]) => { const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x); return [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx]; };
    for (const prim of doc.meshes[node.mesh].primitives) {
      const position = Float32Array.from(read(prim.attributes.POSITION)), normal = Float32Array.from(read(prim.attributes.NORMAL)), uv = Float32Array.from(read(prim.attributes.TEXCOORD_0));
      for (let i = 0; i < position.length; i += 3) {
        position.set(turn([position[i] * s[0], position[i + 1] * s[1], position[i + 2] * s[2]]), i);
        normal.set(turn([normal[i], normal[i + 1], normal[i + 2]]), i);
      }
      out.push({ name: node.name, material: doc.materials[prim.material].name, position, normal, uv, index: Uint32Array.from(read(prim.indices)) });
    }
  }
  return out;
}

/** Which corners hang together: the number of its group for each corner. */
export function groups(index, count) {
  const up = new Uint32Array(count).map((_, i) => i);
  const top = (a) => { while (up[a] !== a) { up[a] = up[up[a]]; a = up[a]; } return a; };
  for (let i = 0; i < index.length; i += 3) { const a = top(index[i]), b = top(index[i + 1]); up[b] = a; const c = top(index[i + 2]); up[c] = a; }
  const number = new Map(), of = new Uint32Array(count);
  for (let i = 0; i < count; i++) { const t = top(i); if (!number.has(t)) number.set(t, number.size); of[i] = number.get(t); }
  return { of, count: number.size };
}
