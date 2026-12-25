/** Lets a view that draws on a canvas take part in image export. */
export interface CanvasExportRequest {
  scope: "current-view" | "full-graph";
  scale: number;
  background: string;
}

type Render = (request: CanvasExportRequest) => HTMLCanvasElement;

const renderers = new WeakMap<HTMLCanvasElement, Render>();

export function registerCanvasExport(canvas: HTMLCanvasElement, render: Render): () => void {
  renderers.set(canvas, render);
  return () => renderers.delete(canvas);
}

export function canvasExporter(container: HTMLElement): Render | null {
  for (const canvas of container.querySelectorAll("canvas")) {
    const render = renderers.get(canvas);
    if (render) return render;
  }
  return null;
}
