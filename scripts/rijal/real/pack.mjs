/** Writes many small arrays into one file: four bytes for the length of the table, the table, then the arrays, pressed by meshoptimizer. */
import fs from "node:fs";
import { MeshoptEncoder } from "meshoptimizer";

await MeshoptEncoder.ready;

export class Pack {
  table = {};
  parts = [];
  size = 0;
  add(name, info, streams) {
    const row = { ...info, streams: {} };
    for (const [key, { data, count, stride, order }] of Object.entries(streams)) {
      const raw = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      const pressed = order ? MeshoptEncoder.encodeIndexBuffer(raw, count, stride) : MeshoptEncoder.encodeVertexBuffer(raw, count, stride);
      row.streams[key] = [this.size, pressed.length, count, stride, order ? 1 : 0];
      const even = pressed.length + (-pressed.length & 3), whole = new Uint8Array(even);
      whole.set(pressed);
      this.parts.push(whole);
      this.size += even;
    }
    this.table[name] = row;
  }
  /** Takes over what a file has and this has not. */
  take(file) {
    const old = fs.readFileSync(file), long = old.readUInt32LE(0), rows = JSON.parse(old.subarray(4, 4 + long));
    for (const [name, row] of Object.entries(rows)) {
      if (this.table[name]) continue;
      for (const one of Object.values(row.streams)) { const even = one[1] + (-one[1] & 3), from = 4 + long + one[0]; this.parts.push(old.subarray(from, from + even)); one[0] = this.size; this.size += even; }
      this.table[name] = row;
    }
  }
  write(file) {
    const text = Buffer.from(JSON.stringify(this.table)), even = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)]), long = Buffer.alloc(4);
    long.writeUInt32LE(even.length);
    fs.writeFileSync(file, Buffer.concat([long, even, ...this.parts]));
    return this.size;
  }
}

/** Corners as 16 whole numbers of a box, ways as bytes, and one byte of shade: 12 bytes a corner, 16 with a picture. */
export function solid(pack, name, { position, normal, uv, shade, index, more = {} }, info = {}) {
  const n = position.length / 3, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.length; i++) { low[i % 3] = Math.min(low[i % 3], position[i]); high[i % 3] = Math.max(high[i % 3], position[i]); }
  const stride = uv ? 16 : 12, bytes = new ArrayBuffer(n * stride), view = new DataView(bytes);
  for (let i = 0; i < n; i++) {
    const at = i * stride;
    for (let k = 0; k < 3; k++) {
      view.setUint16(at + k * 2, Math.round(((position[i * 3 + k] - low[k]) / (high[k] - low[k] || 1)) * 65535), true);
      view.setInt8(at + 6 + k, Math.round(Math.max(-1, Math.min(1, normal[i * 3 + k])) * 127));
    }
    view.setUint8(at + 9, Math.round((shade?.[i] ?? 1) * 255));
    view.setUint8(at + 10, more.a?.[i] ?? 0);
    view.setUint8(at + 11, more.b?.[i] ?? 0);
    if (uv) { view.setUint16(at + 12, Math.round((((uv[i * 2] % 1) + 1) % 1) * 65535), true); view.setUint16(at + 14, Math.round((((uv[i * 2 + 1] % 1) + 1) % 1) * 65535), true); }
  }
  const small = n < 65536 ? Uint16Array.from(index) : Uint32Array.from(index);
  pack.add(name, { ...info, kind: "solid", low, high }, { corners: { data: new Uint8Array(bytes), count: n, stride }, order: { data: small, count: small.length, stride: small.BYTES_PER_ELEMENT, order: true } });
}
