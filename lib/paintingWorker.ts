import { startPainting, type Flow, type Look, type Pointer, type Room, type Scan } from "@/lib/livingPainting";

/** What the page sends. `id` says which painting it is about. */
export type Order =
  | { id: number; what: "start"; canvas: OffscreenCanvas; src: string; room: Room; look: Look }
  | { id: number; what: "fit"; room: Room }
  | { id: number; what: "point"; pointer: Pointer }
  | { id: number; what: "show"; seen: boolean }
  | { id: number; what: "stop" };
/** What it hears back. The first word is whether this browser can paint here at all. */
export type Word = { can: boolean } | { id: number; what: "ready" | "lost" } | { id: number; what: "size"; width: number; height: number };

const page = self as unknown as { onmessage: (e: MessageEvent<Order>) => void; postMessage(data: Word): void };
const flows = new Map<number, Flow>();

/** The file of a painting. The page has shown it already, so it comes out of the browser's own store. */
function opener(src: string) {
  let file: Promise<Blob> | null = null;
  return async (): Promise<Scan> => {
    file ??= fetch(src, { cache: "force-cache" }).then((r) => { if (!r.ok) throw new Error(`${src}: ${r.status}`); return r.blob(); });
    const image = await createImageBitmap(await file);
    return { image, width: image.width, height: image.height };
  };
}

page.onmessage = ({ data: o }) => {
  const { id } = o, flow = flows.get(id);
  if (o.what === "start") {
    flows.set(id, startPainting(o.canvas, opener(o.src), o.room, o.look, {
      ready: () => page.postMessage({ id, what: "ready" }),
      lost: () => page.postMessage({ id, what: "lost" }),
      size: (width, height) => page.postMessage({ id, what: "size", width, height }),
    }));
  } else if (o.what === "fit") flow?.fit(o.room);
  else if (o.what === "point") flow?.point(o.pointer);
  else if (o.what === "show") flow?.show(o.seen);
  else { flow?.stop(); flows.delete(id); }
};

function can() {
  try {
    const gl = new OffscreenCanvas(1, 1).getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl && typeof requestAnimationFrame === "function";
  } catch { return false; }
}
page.postMessage({ can: can() });
