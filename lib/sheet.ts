/**
 * A canvas that is not on the page, to paint on. It works in a worker too, where there is no page to take
 * a canvas from.
 */
export type Sheet = HTMLCanvasElement | OffscreenCanvas;
export type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function sheet(width: number, height: number): Sheet {
  if (typeof document === "undefined") return new OffscreenCanvas(width, height);
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  return c;
}

export const pen = (c: Sheet, settings?: CanvasRenderingContext2DSettings) => c.getContext("2d", settings) as Pen;
