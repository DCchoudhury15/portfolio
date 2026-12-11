"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  linkKind, mediaPath, newId, splitParagraphs, spotifyEmbed, tidyText, youtubeId,
  type Block, type Media, type PostFields, type Side,
} from "@/lib/postFormat";

/* The writing screen. It is laid out like the finished post: the text in the middle and a
   margin on each side. Beside any paragraph you can drop or pick a photo or video, or paste a
   YouTube link, on the left or the right; between paragraphs you can put one in the middle.
   Everything saves by itself a moment after you stop typing (or press Ctrl+S). */

type Cat = { id: string; label: string; color: string };
type Status = "saved" | "dirty" | "saving" | "error";

const SIDES: { id: Side; label: string; title: string }[] = [
  { id: "left", label: "◧", title: "Left margin" },
  { id: "center", label: "▣", title: "Middle, text width" },
  { id: "wide", label: "▭", title: "Middle, wide" },
  { id: "right", label: "◨", title: "Right margin" },
];

async function api(body: unknown) {
  const r = await fetch("/api/blog-editor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Save failed (${r.status})`);
  return j;
}

const ACCEPT = "image/*,video/mp4,video/webm,audio/*,.m4a,.flac,.opus";

type Staged = { path: string; sha: string };
type Uploaded = { src: string; kind: "image" | "video" | "audio"; staged?: Staged };

/** Shrinks a photo in the browser to at most 2000px (WebP, or JPEG where WebP cannot be made),
    so it fits the live site's upload limit. GIFs and anything that fails are sent as they are. */
async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const toBlob = (type: string, q: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));
    let blob = await toBlob("image/webp", 0.82);
    if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg", 0.85);
    if (!blob) return file;
    const ext = blob.type === "image/webp" ? ".webp" : ".jpg";
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ext, { type: blob.type });
  } catch {
    return file;
  }
}

async function uploadFile(slug: string, file: File): Promise<Uploaded> {
  const fd = new FormData();
  fd.set("slug", slug);
  fd.set("file", file);
  const r = await fetch("/api/blog-editor", { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Upload failed (${r.status})`);
  return j;
}

/** A textarea that grows with its text, so the page reads like the post. */
function AutoText(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [props.value]);
  return <textarea ref={ref} rows={1} {...props} />;
}

/* On this laptop every change is written to the post file a moment later. On the live site each
   save is a commit (and a rebuild), so changes are kept on this device as you type and only go to
   GitHub when you press Save; new photos wait as uploaded files until then. */
export default function Editor({ slug, initialFields, initialBlocks, cats, live = false }: {
  slug: string; initialFields: PostFields; initialBlocks: Block[]; cats: Cat[]; live?: boolean;
}) {
  const [fields, setFields] = useState(initialFields);
  const [blocks, setBlocks] = useState(initialBlocks);
  const [staged, setStaged] = useState<Staged[]>([]); // live: uploaded files not committed yet
  const [previews, setPreviews] = useState<Record<string, string>>({}); // live: new files shown from this device
  const [status, setStatus] = useState<Status>("saved");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null); // which drop zone is uploading
  const [linkBox, setLinkBox] = useState<{ blockId: string; start: number; end: number } | null>(null);
  const latest = useRef({ fields, blocks, staged });
  latest.current = { fields, blocks, staged };
  const snapshot = (v: { fields: PostFields; blocks: Block[] }) => JSON.stringify({ fields: v.fields, blocks: v.blocks });
  const lastSaved = useRef(snapshot({ fields: initialFields, blocks: initialBlocks }));
  const draftKey = `blog-draft:${slug}`;

  const color = cats.find((c) => c.id === fields.category)?.color ?? "#cfa24a";
  // Live, a draft's pictures are in the private drafts repo, so the editor shows them through a
  // route only the signed-in owner can open (it sends published pictures on to the site).
  const resolve = (src: string) =>
    previews[src] ??
    (live && src.startsWith("./") ? `/api/blog-editor/media?slug=${slug}&name=${encodeURIComponent(src.slice(2))}` : mediaPath(slug, src));

  const save = useCallback(async () => {
    setStatus("saving");
    const cur = latest.current;
    const snap = snapshot(cur);
    try {
      await api({ action: "save", slug, fields: cur.fields, blocks: cur.blocks, media: cur.staged });
      lastSaved.current = snap;
      if (live) {
        setStaged((s) => s.filter((x) => !cur.staged.includes(x)));
        localStorage.removeItem(draftKey);
        setNote(cur.fields.draft ? "Saved to GitHub as a draft." : "Saved to GitHub. The site shows it in about a minute.");
      }
      setStatus(snapshot(latest.current) === snap ? "saved" : "dirty");
      setError("");
    } catch (e) {
      setStatus("error");
      setError((e as Error).message);
    }
  }, [slug, live, draftKey]);

  // Live: bring back changes this device kept but never saved (after a reload or a lost connection).
  useEffect(() => {
    if (!live) return;
    try {
      const kept = JSON.parse(localStorage.getItem(draftKey) ?? "null");
      if (kept && snapshot(kept) !== lastSaved.current) {
        setFields(kept.fields); setBlocks(kept.blocks); setStaged(kept.staged ?? []);
        setNote("Brought back changes from this device that were not saved yet. Press Save to keep them.");
      }
    } catch { /* nothing kept */ }
  }, [live, draftKey]);

  // After a change: on the laptop, save a moment later; live, keep it on this device until Save.
  useEffect(() => {
    if (snapshot({ fields, blocks }) === lastSaved.current && !staged.length) return;
    setStatus("dirty");
    const t = setTimeout(() => {
      if (live) localStorage.setItem(draftKey, JSON.stringify({ fields, blocks, staged }));
      else save();
    }, live ? 500 : 1200);
    return () => clearTimeout(t);
  }, [fields, blocks, staged, save, live, draftKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
    };
    const onLeave = (e: BeforeUnloadEvent) => { if (status === "dirty" || status === "saving") e.preventDefault(); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onLeave);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("beforeunload", onLeave); };
  }, [save, status]);

  const setField = <K extends keyof PostFields>(k: K, v: PostFields[K]) => setFields((f) => ({ ...f, [k]: v }));

  /* ---- blocks ---- */
  const updateBlock = (id: string, fn: (b: Block) => Block) => setBlocks((bs) => bs.map((b) => (b.id === id ? fn(b) : b)));

  // A paragraph with a blank line inside becomes several paragraphs, so each can hold its own photos.
  const splitBlock = (id: string) => setBlocks((bs) => {
    const i = bs.findIndex((b) => b.id === id);
    const parts = splitParagraphs(bs[i].text);
    if (parts.length < 2) return bs;
    const pieces = parts.map((t, k) => ({ id: k === 0 ? bs[i].id : newId(), text: t, media: k === 0 ? bs[i].media : [] }));
    return [...bs.slice(0, i), ...pieces, ...bs.slice(i + 1)];
  });

  const focusBlock = (id: string, at: number) => setTimeout(() => {
    const ta = document.querySelector<HTMLTextAreaElement>(`[data-block="${id}"]`);
    ta?.focus();
    ta?.setSelectionRange(at, at);
  }, 30);

  // Ctrl+Enter or the scissors button: cut the paragraph in two where the cursor is.
  // Photos stay with the first half.
  const splitAt = (id: string) => {
    const ta = document.querySelector<HTMLTextAreaElement>(`[data-block="${id}"]`);
    if (!ta) return;
    const at = ta.selectionStart;
    const nid = newId();
    setBlocks((bs) => {
      const i = bs.findIndex((b) => b.id === id);
      const t = bs[i].text;
      const first = { ...bs[i], text: t.slice(0, at).trimEnd() };
      const second = { id: nid, text: t.slice(at).trimStart(), media: [] as Media[] };
      return [...bs.slice(0, i), first, second, ...bs.slice(i + 1)];
    });
    focusBlock(nid, 0);
  };

  // Backspace at the very start of a paragraph: join it to the one above, like a word processor.
  const joinWithPrevious = (id: string) => {
    const i = blocks.findIndex((b) => b.id === id);
    if (i < 1) return;
    const prev = blocks[i - 1], cur = blocks[i];
    const head = prev.text.trimEnd();
    const tail = cur.text.trimStart();
    const glue = head && tail ? " " : "";
    const joined = { ...prev, text: head + glue + tail, media: [...prev.media, ...cur.media] };
    setBlocks([...blocks.slice(0, i - 1), joined, ...blocks.slice(i + 1)]);
    focusBlock(prev.id, head.length + glue.length);
  };

  // "Tidy text": fix spacing everywhere and make each line of plain text its own paragraph.
  // The step before is kept so Undo can bring it back.
  // Undo is offered only until the next edit, so it can never throw away newer writing.
  const beforeTidy = useRef<Block[] | null>(null);
  const tidied = useRef<Block[] | null>(null);
  const tidyAll = () => {
    const next: Block[] = [];
    for (const b of blocks) {
      const parts = splitParagraphs(tidyText(b.text));
      if (!parts.length) { next.push({ ...b, text: "" }); continue; }
      parts.forEach((t, k) => next.push({ id: k === 0 ? b.id : newId(), text: t, media: k === 0 ? b.media : [] }));
    }
    if (JSON.stringify(next.map((b) => b.text)) === JSON.stringify(blocks.map((b) => b.text))) {
      setNote("Nothing to tidy: the spacing already looks right.");
      return;
    }
    beforeTidy.current = blocks;
    tidied.current = next;
    const added = next.length - blocks.length;
    setBlocks(next);
    setNote(`Tidied the spacing${added > 0 ? ` and made ${added} new paragraph${added === 1 ? "" : "s"}` : ""}.`);
  };
  const undoTidy = () => {
    if (!beforeTidy.current || blocks !== tidied.current) return;
    setBlocks(beforeTidy.current);
    beforeTidy.current = null;
    setNote("");
  };

  const addBlockAfter = (index: number) => setBlocks((bs) => {
    const nb = { id: newId(), text: "", media: [] };
    setTimeout(() => document.querySelector<HTMLTextAreaElement>(`[data-block="${nb.id}"]`)?.focus(), 30);
    return [...bs.slice(0, index + 1), nb, ...bs.slice(index + 1)];
  });

  const removeBlock = (id: string) => setBlocks((bs) => {
    if (bs.length === 1) return [{ ...bs[0], text: "" }];
    const i = bs.findIndex((b) => b.id === id);
    const keep = bs[i].media;
    const rest = bs.filter((b) => b.id !== id);
    // Its photos move to the next paragraph (or the one before, if it was last).
    const j = Math.min(i, rest.length - 1);
    rest[j] = { ...rest[j], media: [...keep, ...rest[j].media] };
    return rest;
  });

  /* ---- links: select words, press Ctrl+K (or the link button), paste the address ---- */
  const openLink = (blockId: string) => {
    const ta = document.querySelector<HTMLTextAreaElement>(`[data-block="${blockId}"]`);
    if (!ta) return;
    setLinkBox({ blockId, start: ta.selectionStart, end: ta.selectionEnd });
  };
  const addLinkText = (url: string) => {
    if (!linkBox) return;
    let href = url.trim();
    if (!href) return;
    // "github.com/x" works too: anything that is not a site path, #part or mailto: gets https://
    if (!/^(https?:\/\/|mailto:|\/|#)/i.test(href)) href = `https://${href}`;
    const { blockId, start, end } = linkBox;
    let selFrom = 0, selTo = 0;
    updateBlock(blockId, (b) => {
      const a = Math.min(start, b.text.length), z = Math.min(Math.max(end, a), b.text.length);
      const words = b.text.slice(a, z) || "link text";
      selFrom = a + 1; selTo = a + 1 + words.length;
      return { ...b, text: `${b.text.slice(0, a)}[${words}](${href})${b.text.slice(z)}` };
    });
    setLinkBox(null);
    // Back to the paragraph, with the link's words selected so they are easy to retype.
    setTimeout(() => {
      const ta = document.querySelector<HTMLTextAreaElement>(`[data-block="${blockId}"]`);
      ta?.focus();
      ta?.setSelectionRange(selFrom, selTo);
    }, 20);
  };

  /* ---- media ---- */
  const findMedia = (bs: Block[], mid: string) => {
    for (const b of bs) { const m = b.media.find((x) => x.id === mid); if (m) return m; }
  };
  const updateMedia = (mid: string, patch: Partial<Media>) =>
    setBlocks((bs) => bs.map((b) => ({ ...b, media: b.media.map((m) => (m.id === mid ? { ...m, ...patch } : m)) })));
  const removeMedia = (mid: string) => setBlocks((bs) => bs.map((b) => ({ ...b, media: b.media.filter((m) => m.id !== mid) })));
  const moveMedia = (mid: string, toBlock: string, side?: Side) => setBlocks((bs) => {
    const m = findMedia(bs, mid);
    if (!m) return bs;
    const moved = { ...m, side: side ?? m.side };
    return bs.map((b) => {
      const media = b.media.filter((x) => x.id !== mid);
      return b.id === toBlock ? { ...b, media: [...media, moved] } : { ...b, media };
    });
  });
  const shiftMedia = (mid: string, dir: -1 | 1) => {
    const i = blocks.findIndex((b) => b.media.some((m) => m.id === mid));
    const j = i + dir;
    if (j >= 0 && j < blocks.length) moveMedia(mid, blocks[j].id);
  };

  const addFiles = async (blockId: string, side: Side, files: FileList | File[], zone: string) => {
    setBusy(zone);
    setError("");
    for (const file of Array.from(files)) {
      try {
        const send = live ? await shrinkImage(file) : file;
        const { src, kind, staged: st } = await uploadFile(slug, send);
        if (st) { setStaged((s) => [...s, st]); setPreviews((p) => ({ ...p, [src]: URL.createObjectURL(send) })); }
        const m: Media = { id: newId(), kind, side, src, caption: "" };
        updateBlock(blockId, (b) => ({ ...b, media: [...b.media, m] }));
      } catch (e) {
        setError(`${file.name}: ${(e as Error).message}`);
      }
    }
    setBusy(null);
  };

  // A pasted YouTube or Spotify link (song, album, playlist, artist or podcast).
  const linkMedia = (side: Side, url: string): Media | undefined => {
    const kind = linkKind(url.trim());
    if (!kind) { setError("Paste a YouTube link or a Spotify share link (song, album, playlist, artist or podcast)."); return undefined; }
    setError("");
    return { id: newId(), kind, side, src: url.trim(), caption: "" };
  };
  const addLink = (blockId: string, side: Side, url: string) => {
    const m = linkMedia(side, url);
    if (!m) return false;
    updateBlock(blockId, (b) => ({ ...b, media: [...b.media, m] }));
    return true;
  };

  /** A place that takes new files, a YouTube link, or a media card dragged from elsewhere. */
  const dropProps = (blockId: string, side: Side, zone: string) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); (e.currentTarget as HTMLElement).classList.add("over"); },
    onDragLeave: (e: React.DragEvent) => (e.currentTarget as HTMLElement).classList.remove("over"),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).classList.remove("over");
      const mid = e.dataTransfer.getData("application/x-blog-media");
      if (mid) moveMedia(mid, blockId, side);
      else if (e.dataTransfer.files.length) addFiles(blockId, side, e.dataTransfer.files, zone);
    },
  });

  /* ---- cover ---- */
  const coverInput = useRef<HTMLInputElement>(null);
  const setCover = async (file: File) => {
    setBusy("cover");
    try {
      const send = live ? await shrinkImage(file) : file;
      const { src, kind, staged: st } = await uploadFile(slug, send);
      if (kind !== "image") throw new Error("The cover has to be a picture.");
      if (st) { setStaged((s) => [...s, st]); setPreviews((p) => ({ ...p, [src]: URL.createObjectURL(send) })); }
      setField("cover", src);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(null);
  };

  const statusText = live
    ? { saved: "Saved to GitHub", dirty: "Not saved yet · kept on this device", saving: "Saving to GitHub…", error: "Not saved" }[status]
    : { saved: "Saved", dirty: "Unsaved changes", saving: "Saving…", error: "Not saved" }[status];

  return (
    <div className="ed" style={{ ["--c" as string]: color }}>
      <div className="ed-bar ui">
        <Link href="/blog/write">← All posts</Link>
        <span className={`ed-status ${status}`}>{statusText}</span>
        <label className="ed-toggle">
          <input type="checkbox" checked={!fields.draft} onChange={(e) => setField("draft", !e.target.checked)} />
          <span>{fields.draft ? (live ? "Draft, hidden from the site" : "Draft, only on localhost") : "Ready to publish"}</span>
        </label>
        {/* Live, a draft has no page yet, and a post's page shows what was last published. */}
        {(!live || !fields.draft) && (
          <a className="ed-btn" href={`/blog/${slug}`} target="_blank" rel="noopener">{live ? "View live ↗" : "Preview ↗"}</a>
        )}
        <button className="ed-btn" type="button" onClick={tidyAll} title="Fix extra spaces and spaces before commas and full stops, and make every line its own paragraph">Tidy text</button>
        <button className="ed-btn primary" type="button" onClick={save}>Save</button>
      </div>
      {error && <p className="ed-error ui" role="alert">{error} <button type="button" onClick={() => setError("")}>×</button></p>}
      {note && !error && (
        <p className="ed-note ui" role="status">
          {note}
          {beforeTidy.current && blocks === tidied.current && <button type="button" className="ed-undo" onClick={undoTidy}>Undo</button>}
          <button type="button" onClick={() => { setNote(""); beforeTidy.current = null; }}>×</button>
        </p>
      )}

      <section className="ed-meta">
        <div className="ed-cats ui" role="radiogroup" aria-label="Topic">
          {cats.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={fields.category === c.id} style={{ ["--c" as string]: c.color }} onClick={() => setField("category", c.id)}>
              <i /> {c.label}
            </button>
          ))}
        </div>
        <AutoText className="ed-title" value={fields.title} placeholder="Title" onChange={(e) => setField("title", e.target.value.replace(/\n/g, " "))} />
        <AutoText className="ed-summary" value={fields.summary} placeholder="One line about the post. It shows on the list page and when the link is shared." onChange={(e) => setField("summary", e.target.value.replace(/\n/g, " "))} />
        <div className="ed-row ui">
          <label>Date <input type="date" value={fields.date} onChange={(e) => setField("date", e.target.value)} /></label>
          <div className="grow ed-field">
            <span>Tags</span>
            <TagInput tags={fields.tags} onChange={(t) => setField("tags", t)} />
          </div>
        </div>
        <div className="ed-cover ui">
          {fields.cover ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={resolve(fields.cover)} alt="" />
              <input value={fields.coverAlt ?? ""} placeholder="What the cover shows (for screen readers)" onChange={(e) => setField("coverAlt", e.target.value)} />
              <button type="button" onClick={() => setField("cover", undefined)}>Remove cover</button>
            </>
          ) : (
            <button type="button" className="ed-add" onClick={() => coverInput.current?.click()} disabled={busy === "cover"}>
              {busy === "cover" ? "Uploading…" : "+ Cover picture (optional)"}
            </button>
          )}
          <input ref={coverInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setCover(f); e.target.value = ""; }} />
        </div>
      </section>

      <p className="ed-help ui">
        Write in the middle. A blank line starts a new paragraph. Beside any paragraph, add a photo or video on the left or
        right; between paragraphs, add one in the middle. Photos, GIFs, videos and audio files upload from your computer; YouTube
        videos and Spotify songs, albums or playlists go in as a link. Drag anything to move it.
        You can write everything in one go: press <code>Ctrl+Enter</code> (or ✂) to cut a paragraph in two where the cursor is,
        <code>Backspace</code> at the start of a paragraph to join it to the one above, and <b>Tidy text</b> at the top to fix
        extra spaces and make every line its own paragraph. To make a link, select the words and press <code>Ctrl+K</code> (or the 🔗 button beside the paragraph).
        Markdown works: <code>## Heading</code>, <code>**bold**</code>, <code>*italic*</code>, <code>[link](https://…)</code>, <code>- list</code>, <code>&gt; quote</code>.
      </p>

      <div className="ed-canvas">
        <Inserter onText={() => addBlockAfter(-1)} drop={dropProps(blocks[0].id, "center", "top")}
          onFiles={(f) => addFiles(blocks[0].id, "center", f, "top")} onYouTube={(u) => addLink(blocks[0].id, "center", u)} busy={busy === "top"} />
        {blocks.map((b, i) => (
          <div key={b.id}>
            <div className="ed-block">
              {(["left", "right"] as const).map((side) => (
                <div key={side} className={`ed-rail ${side}`} {...dropProps(b.id, side, `${b.id}-${side}`)}>
                  {b.media.filter((m) => m.side === side).map((m) => (
                    <MediaCard key={m.id} m={m} src={resolve(m.src)} first={i === 0} last={i === blocks.length - 1}
                      onChange={(p) => updateMedia(m.id, p)} onRemove={() => removeMedia(m.id)} onShift={(d) => shiftMedia(m.id, d)} />
                  ))}
                  <AddZone side={side} busy={busy === `${b.id}-${side}`}
                    onFiles={(f) => addFiles(b.id, side, f, `${b.id}-${side}`)} onYouTube={(u) => addLink(b.id, side, u)} />
                </div>
              ))}
              <div className="ed-text">
                {b.media.filter((m) => m.side === "center" || m.side === "wide").map((m) => (
                  <MediaCard key={m.id} m={m} src={resolve(m.src)} first={i === 0} last={i === blocks.length - 1}
                    onChange={(p) => updateMedia(m.id, p)} onRemove={() => removeMedia(m.id)} onShift={(d) => shiftMedia(m.id, d)} />
                ))}
                <AutoText
                  data-block={b.id}
                  value={b.text}
                  placeholder={i === 0 ? "Start writing…" : "Write here…"}
                  className={/^#{1,3} /.test(b.text) ? "heading" : /^\s*(<|```)/.test(b.text) ? "code" : ""}
                  onChange={(e) => updateBlock(b.id, (x) => ({ ...x, text: e.target.value }))}
                  onBlur={() => splitBlock(b.id)}
                  onKeyDown={(e) => {
                    const ta = e.currentTarget;
                    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openLink(b.id); }
                    else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); splitAt(b.id); }
                    else if (e.key === "Backspace" && i > 0 && ta.selectionStart === 0 && ta.selectionEnd === 0) { e.preventDefault(); joinWithPrevious(b.id); }
                  }}
                />
                <button type="button" className="ed-del ui" title="Delete this paragraph" onClick={() => removeBlock(b.id)}>×</button>
                {/* mouse-down is cancelled so the selected words stay selected */}
                <button type="button" className="ed-link ui" title="Make the selected words a link (Ctrl+K)" onMouseDown={(e) => e.preventDefault()} onClick={() => openLink(b.id)}>🔗</button>
                <button type="button" className="ed-cut ui" title="Cut this paragraph in two where the cursor is (Ctrl+Enter)" onMouseDown={(e) => e.preventDefault()} onClick={() => splitAt(b.id)}>✂</button>
                {linkBox?.blockId === b.id && <LinkForm onAdd={addLinkText} onClose={() => setLinkBox(null)} />}
              </div>
            </div>
            <Inserter
              onText={() => addBlockAfter(i)}
              drop={i + 1 < blocks.length ? dropProps(blocks[i + 1].id, "center", `ins-${b.id}`) : undefined}
              onFiles={(f) => {
                if (i + 1 < blocks.length) addFiles(blocks[i + 1].id, "center", f, `ins-${b.id}`);
                else { const nb = { id: newId(), text: "", media: [] }; setBlocks((bs) => [...bs, nb]); setTimeout(() => addFiles(nb.id, "center", f, `ins-${b.id}`), 0); }
              }}
              onYouTube={(u) => {
                if (i + 1 < blocks.length) return addLink(blocks[i + 1].id, "center", u);
                const m = linkMedia("center", u);
                if (!m) return false;
                setBlocks((bs) => [...bs, { id: newId(), text: "", media: [m] }]);
                return true;
              }}
              busy={busy === `ins-${b.id}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/* Tags as chips: type a word and press Enter, Space or a comma to add it; × or Backspace removes one.
   Pasting "linux, docker guitar" adds all three. */
function TagInput({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState("");
  const add = (raw: string) => {
    const words = raw.split(/[\s,]+/).map((w) => w.replace(/^#/, "").trim()).filter(Boolean);
    const next = [...tags];
    for (const w of words) if (!next.some((t) => t.toLowerCase() === w.toLowerCase())) next.push(w);
    if (next.length !== tags.length) onChange(next);
  };
  return (
    <div className="ed-tags" onClick={(e) => (e.currentTarget.querySelector("input") as HTMLInputElement | null)?.focus()}>
      {tags.map((t) => (
        <span key={t} className="ed-tag ui">
          #{t}
          <button type="button" aria-label={`Remove tag ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}>×</button>
        </span>
      ))}
      <input
        value={text}
        placeholder={tags.length ? "add another" : "linux, docker, guitar"}
        aria-label="Add a tag"
        onChange={(e) => {
          const v = e.target.value;
          // A space or comma ends the tag being typed (this also handles pasted lists).
          if (/[\s,]/.test(v)) {
            const cut = Math.max(v.lastIndexOf(" "), v.lastIndexOf(","));
            add(v.slice(0, cut));
            setText(v.slice(cut + 1));
          } else setText(v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); add(text); setText(""); }
          else if (e.key === "Backspace" && !text && tags.length) onChange(tags.slice(0, -1));
        }}
        onBlur={() => { if (text.trim()) { add(text); setText(""); } }}
      />
    </div>
  );
}

/* The small box that asks for a link's address. */
function LinkForm({ onAdd, onClose }: { onAdd: (url: string) => void; onClose: () => void }) {
  const [url, setUrl] = useState("");
  return (
    <form className="ed-linkform ui" onSubmit={(e) => { e.preventDefault(); onAdd(url); }}>
      <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste the link, e.g. https://github.com/…"
        onKeyDown={(e) => { if (e.key === "Escape") onClose(); }} />
      <button type="submit">Add link</button>
      <button type="button" onClick={onClose} aria-label="Cancel">×</button>
    </form>
  );
}

/* The dashed "+ Photo or video" spot in a margin. */
function AddZone({ side, busy, onFiles, onYouTube }: { side: Side; busy: boolean; onFiles: (f: FileList) => void; onYouTube: (u: string) => boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [yt, setYt] = useState(false);
  const [url, setUrl] = useState("");
  return (
    <div className={`ed-zone ui ${side}`}>
      {busy ? <span className="ed-busy">Uploading…</span> : yt ? (
        <form onSubmit={(e) => { e.preventDefault(); if (onYouTube(url)) { setUrl(""); setYt(false); } }}>
          <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="YouTube or Spotify link" />
          <button type="submit">Add</button>
          <button type="button" onClick={() => setYt(false)}>×</button>
        </form>
      ) : (
        <>
          <button type="button" title="A photo, GIF, video or audio file" onClick={() => input.current?.click()}>+ Photo · video · audio</button>
          <button type="button" title="A YouTube video or a Spotify song, album or playlist" onClick={() => setYt(true)}>+ YouTube · Spotify</button>
        </>
      )}
      <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ""; }} />
    </div>
  );
}

/* The thin line between paragraphs: add a paragraph, or a photo/video in the middle. */
function Inserter({ onText, onFiles, onYouTube, drop, busy }: {
  onText: () => void; onFiles: (f: FileList) => void; onYouTube: (u: string) => boolean;
  drop?: Record<string, (e: React.DragEvent) => void>; busy: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [yt, setYt] = useState(false);
  const [url, setUrl] = useState("");
  return (
    <div className="ed-ins ui" {...drop}>
      {busy ? <span className="ed-busy">Uploading…</span> : yt ? (
        <form onSubmit={(e) => { e.preventDefault(); if (onYouTube(url)) { setUrl(""); setYt(false); } }}>
          <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="YouTube or Spotify link" />
          <button type="submit">Add</button>
          <button type="button" onClick={() => setYt(false)}>×</button>
        </form>
      ) : (
        <span className="ed-ins-btns">
          <button type="button" onClick={onText}>+ Paragraph</button>
          <button type="button" onClick={() => input.current?.click()}>+ Photo · video · audio here</button>
          <button type="button" onClick={() => setYt(true)}>+ YouTube · Spotify here</button>
        </span>
      )}
      <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = ""; }} />
    </div>
  );
}

function MediaCard({ m, src, first, last, onChange, onRemove, onShift }: {
  m: Media; src: string; first: boolean; last: boolean;
  onChange: (p: Partial<Media>) => void; onRemove: () => void; onShift: (d: -1 | 1) => void;
}) {
  const [missing, setMissing] = useState(false);
  const yt = m.kind === "youtube" ? youtubeId(m.src) : undefined;
  return (
    <figure
      className={`ed-media side-${m.side}`}
      draggable
      onDragStart={(e) => { e.dataTransfer.setData("application/x-blog-media", m.id); e.dataTransfer.effectAllowed = "move"; }}
    >
      <div className="ed-media-tools ui">
        <span className="ed-sides" role="group" aria-label="Where it sits">
          {SIDES.map((s) => (
            <button key={s.id} type="button" title={s.title} aria-pressed={m.side === s.id} onClick={() => onChange({ side: s.id })}>{s.label}</button>
          ))}
        </span>
        <button type="button" title="Move to the paragraph above" disabled={first} onClick={() => onShift(-1)}>↑</button>
        <button type="button" title="Move to the paragraph below" disabled={last} onClick={() => onShift(1)}>↓</button>
        {m.kind === "video" && (
          <button type="button" title="Loop: plays by itself without sound, like a GIF" aria-pressed={!!m.loop} onClick={() => onChange({ loop: !m.loop })}>⟳</button>
        )}
        <button type="button" className="danger" title="Remove" onClick={onRemove}>×</button>
      </div>
      {m.kind === "image" && (
        // eslint-disable-next-line @next/next/no-img-element
        missing
          ? <div className="ed-missing ui">Uploaded. It shows here after the post is saved and the site has updated.</div>
          : <img src={src} alt="" draggable={false} onError={() => setMissing(true)} />
      )}
      {m.kind === "video" && (m.loop ? <video src={src} autoPlay muted loop playsInline /> : <video src={src} controls playsInline preload="metadata" />)}
      {m.kind === "youtube" && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`https://i.ytimg.com/vi/${yt}/hqdefault.jpg`} alt="" draggable={false} />
      )}
      {m.kind === "audio" && (
        <div className="ed-audio"><span aria-hidden="true">♪</span><audio src={src} controls preload="metadata" /></div>
      )}
      {m.kind === "spotify" && (() => {
        const e = spotifyEmbed(m.src);
        return e ? <iframe className="spotify" src={e.src} height={152} title="Spotify" loading="lazy" allow="encrypted-media" /> : null;
      })()}
      <input className="ed-caption" value={m.caption ?? ""} placeholder={m.kind === "audio" ? "Title of the recording" : "Caption (optional)"} onChange={(e) => onChange({ caption: e.target.value })} />
    </figure>
  );
}
