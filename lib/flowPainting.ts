import type { Flow, Look, Pointer, Room, Says } from "@/lib/livingPainting";
import type { Order, Word } from "@/lib/paintingWorker";

// The page's side of a moving painting: it makes the canvas, and passes on what happens on the page (its size,
// the pointer, whether anyone can see it). The painting itself is worked out and drawn in a worker, so the
// page stays free to scroll. Browsers that cannot do that draw it on the page.

// Chrome lets one worker keep four WebGL canvases, and takes the oldest away when there is a fifth. So a
// worker gets three paintings at most, and the next one opens another worker.
const EACH = 3;
type Studio = { worker: Promise<Worker | null>; busy: number };
const studios: Studio[] = [];
let count = 0;

function openWorker(): Promise<Worker | null> {
  return new Promise((give) => {
    if (typeof Worker === "undefined" || !("transferControlToOffscreen" in HTMLCanvasElement.prototype)) return give(null);
    try {
      const worker = new Worker(new URL("./paintingWorker.ts", import.meta.url), { type: "module" });
      worker.addEventListener("message", (e: MessageEvent<Word>) => { const ok = "can" in e.data && e.data.can; if (!ok) worker.terminate(); give(ok ? worker : null); }, { once: true });
      worker.addEventListener("error", () => give(null), { once: true });
    } catch { give(null); }
  });
}
/** A place in a worker for one painting. Whoever takes it gives it back with busy--. */
function takePlace(): Studio {
  let studio = studios.find((s) => s.busy < EACH);
  if (!studio) studios.push((studio = { worker: openWorker(), busy: 0 }));
  studio.busy++;
  return studio;
}

/** Starts a painting in the worker, and gives the same controls as one on the page. */
function paintInWorker(worker: Worker, canvas: HTMLCanvasElement, src: string, room: Room, look: Look, says: Says): Flow {
  const id = ++count, away = canvas.transferControlToOffscreen();
  const send = (o: Order, give: Transferable[] = []) => worker.postMessage(o, give);
  const hear = ({ data: d }: MessageEvent<Word>) => {
    if (!("id" in d) || d.id !== id) return;
    if (d.what === "size") says.size(d.width, d.height); else says[d.what]();
  };
  worker.addEventListener("message", hear);
  send({ id, what: "start", canvas: away, src, room, look }, [away]);
  return {
    fit: (r) => send({ id, what: "fit", room: r }), point: (pointer) => send({ id, what: "point", pointer }), show: (seen) => send({ id, what: "show", seen }),
    stop: () => { worker.removeEventListener("message", hear); send({ id, what: "stop" }); },
  };
}

/**
 * Makes a painting move on `canvas`, which lies over the plain picture `img`. onLive is told when the
 * canvas can take over, and when it has to give way to the plain picture again. Returns a stop function.
 */
export function flowPainting(canvas: HTMLCanvasElement, img: HTMLImageElement, look: Omit<Look, "still">, onLive: (live: boolean) => void) {
  let gone = false, flow: Flow | null = null, pointer: Pointer = null, seen = true, at: { x: number; y: number } | null = null;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // The plain picture lies in the same place. Its own size, without the slow drift it may have.
  const room = (): Room => { const s = getComputedStyle(img); return { width: parseFloat(s.width) || 1, height: parseFloat(s.height) || 1, dpr: devicePixelRatio || 1 }; };
  const says: Says = {
    ready: () => { if (!gone) onLive(true); },
    lost: () => { if (!gone) onLive(false); },
    // Exactly as large as its dots are on screen: stretched by even half a dot it would be soft.
    size: (width, height) => { canvas.style.width = `${width}px`; canvas.style.height = `${height}px`; },
  };
  const place = takePlace();
  place.worker.then(async (worker) => {
    if (gone) return;
    const all: Look = { ...look, still };
    if (worker) flow = paintInWorker(worker, canvas, img.currentSrc || img.src, room(), all, says);
    else {
      const { startPainting } = await import("@/lib/livingPainting");
      if (gone) return;
      flow = startPainting(canvas, async () => { await img.decode().catch(() => {}); return { image: img, width: img.naturalWidth, height: img.naturalHeight }; }, room(), all, says);
    }
    flow.show(seen);
  });

  const io = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; flow?.show(seen); });
  io.observe(canvas);
  let t: ReturnType<typeof setTimeout>;
  const onResize = () => { clearTimeout(t); t = setTimeout(() => flow?.fit(room()), 200); };
  addEventListener("resize", onResize);

  // Follow the pointer on the window, not the canvas, because text can lie over a painting.
  // A finger only counts while it is down; a mouse counts until it leaves the page. Scrolling moves the
  // painting under a resting pointer.
  const tell = () => {
    let now: Pointer = null;
    if (at && seen) {
      const box = canvas.getBoundingClientRect(), x = (at.x - box.left) / box.width, y = (at.y - box.top) / box.height;
      if (box.width && x >= 0 && x <= 1 && y >= 0 && y <= 1) now = { x, y, width: box.width };
    }
    if (now || pointer) flow?.point(now);
    pointer = now;
  };
  const onPoint = (e: PointerEvent) => { at = { x: e.clientX, y: e.clientY }; tell(); };
  const onLift = (e: PointerEvent) => { if (e.pointerType !== "mouse") { at = null; tell(); } };
  const onLeave = () => { at = null; tell(); };
  const onScroll = () => { if (at) tell(); };
  const root = document.documentElement, quiet = new AbortController(), often = { passive: true, signal: quiet.signal };
  if (!still) {
    addEventListener("pointermove", onPoint, often); addEventListener("pointerdown", onPoint, often); addEventListener("scroll", onScroll, often);
    addEventListener("pointerup", onLift, often); addEventListener("pointercancel", onLift, often);
    root.addEventListener("pointerleave", onLeave, often);
  }
  return () => { gone = true; quiet.abort(); io.disconnect(); clearTimeout(t); removeEventListener("resize", onResize); flow?.stop(); place.busy--; };
}
