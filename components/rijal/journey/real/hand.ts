import type { Hand } from "./shop";

/** The workshop on another thread, at the other end of this line. */
export function away(line: MessagePort, sun: { x: number; y: number; z: number }): Hand {
  const open = new Map<number, [(value: never) => void, (error: Error) => void]>();
  let next = 0;
  line.onmessage = ({ data }: MessageEvent<{ id: number; value: never; error?: string }>) => { const [done, fail] = open.get(data.id)!; open.delete(data.id); if (data.error) fail(new Error(data.error)); else done(data.value); };
  line.postMessage({ sun: { x: sun.x, y: sun.y, z: sun.z } });
  return { ask: (task, ...what) => new Promise((done, fail) => { const id = next++; open.set(id, [done as (value: never) => void, fail]); line.postMessage({ id, task, what }); }), end: () => line.close() };
}
