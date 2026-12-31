import { arrays } from "./shape";
import { Shop } from "./shop";

/** The workshop on a thread of its own. */
let shop: Shop | null = null;
type Asked = { id: number; task: keyof Shop; what: unknown[] } | { sun: { x: number; y: number; z: number } };
// Who asks is another thread again: the page only puts the two in touch.
self.onmessage = ({ data: line }: MessageEvent<MessagePort>) => {
  line.onmessage = ({ data }: MessageEvent<Asked>) => {
    if ("sun" in data) { shop = new Shop(data.sun); return; }
    const { id, task, what } = data;
    Promise.resolve().then(() => (shop![task] as (...all: unknown[]) => unknown)(...what)).then((value) => line.postMessage({ id, value }, arrays(value)), (error) => line.postMessage({ id, error: String((error as Error)?.stack ?? error) }));
  };
};
