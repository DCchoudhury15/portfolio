import { growTree } from "@/lib/treeArt";
import type { Size } from "@/lib/treeSizes";

// Paints one tree, sends it to the page, and is done.
const page = self as unknown as { onmessage: (e: MessageEvent<{ size: Size; height: number; dpr: number }>) => void; postMessage(data: unknown, give?: Transferable[]): void };

page.onmessage = async ({ data }) => {
  try {
    const { pieces, perches } = (await growTree(data.size, data.height, data.dpr, () => false, async () => {}))!;
    const sent = pieces.map(({ sheet, ...where }) => ({ ...where, picture: (sheet as OffscreenCanvas).transferToImageBitmap() }));
    page.postMessage({ pieces: sent, perches }, sent.map((p) => p.picture));
  } catch { page.postMessage(null); } // then the page paints it
};
