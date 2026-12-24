"use client";
import { Camera, Images, LoaderCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { addScanned } from "@/actions/pantry";

type Photo = { url: string; blob: Blob };
type Found = { name: string; quantity: string; sure: boolean; use_soon: boolean; keep: boolean };
const MAX_PHOTOS = 4, LONG_SIDE = 1800;

/** Shrinks a phone photo (often 5–12 MB) so four fit in one upload, and drops its location data. */
async function shrink(file: File): Promise<Photo> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, LONG_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.65, 0.45]) {
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
      if (blob && (blob.size < 950_000 || quality === 0.45)) return { url: URL.createObjectURL(blob), blob };
    }
    throw new Error("Could not read photo");
  } finally { URL.revokeObjectURL(url); }
}

export function Scanner() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [found, setFound] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState<"" | "photos" | "reading" | "saving">("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const camera = useRef<HTMLInputElement>(null), gallery = useRef<HTMLInputElement>(null), review = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (found?.length) review.current?.focus(); }, [found?.length]);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const room = MAX_PHOTOS - photos.length, picked = [...files].slice(0, room);
    setBusy("photos"); setMessage(files.length > room ? { ok: false, text: `Up to ${MAX_PHOTOS} photos at a time. The rest were left out.` } : null);
    const ready = await Promise.allSettled(picked.map(shrink));
    if (ready.some((r) => r.status === "rejected")) setMessage({ ok: false, text: "One photo couldn't be opened. Try taking it again." });
    setPhotos((p) => [...p, ...ready.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))]);
    setBusy("");
  }
  async function read() {
    setBusy("reading"); setMessage(null);
    try {
      const body = new FormData();
      photos.forEach((p, i) => body.append("photos", p.blob, `photo-${i}.jpg`));
      const res = await fetch("/api/scan", { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { items?: Omit<Found, "keep">[]; message?: string };
      if (!res.ok || !data.items) throw new Error(data.message ?? "Something went wrong reading the photos. Please try again.");
      if (!data.items.length) setMessage({ ok: false, text: "No food was found. Try a brighter photo, closer up, with the door fully open." });
      else setFound(data.items.map((i) => ({ ...i, keep: i.sure })));
    } catch (e) {
      setMessage({ ok: false, text: e instanceof TypeError ? "You seem to be offline. Check the connection and try again." : (e as Error).message });
    }
    setBusy("");
  }
  async function save() {
    setBusy("saving"); setMessage(null);
    try {
      const result = await addScanned(found!.filter((f) => f.keep).map(({ name, quantity, use_soon }) => ({ name, quantity, use_soon })));
      setMessage(result && { ok: result.ok, text: result.message });
      if (result?.ok) { photos.forEach((p) => URL.revokeObjectURL(p.url)); setPhotos([]); setFound(null); }
    } catch { setMessage({ ok: false, text: "That didn't save. Check the connection and try again." }); }
    setBusy("");
  }
  const change = (i: number, over: Partial<Found>) => setFound((f) => f!.map((x, j) => (j === i ? { ...x, ...over } : x)));
  const kept = found?.filter((f) => f.keep).length ?? 0;

  return (
    <div className="card p-2">
      <div className="panel panel-lunch pl-6 pt-6 md:pl-12 md:pt-12">
        <div className="rounded-tl-lg bg-paper p-5 md:p-7">
          {found ? (
            <>
              <h2 ref={review} tabIndex={-1} className="heading outline-none">Check the list</h2>
              <p className="mt-1 text-[15px] leading-6 text-soft">Fix anything that&rsquo;s wrong. Items we weren&rsquo;t sure about are left unticked.</p>
              <ul className="mt-4 divide-y border-y">
                {found.map((f, i) => (
                  <li key={i} className="grid grid-cols-[24px_1fr_88px] items-center gap-3 py-2">
                    <input type="checkbox" className="check" checked={f.keep} onChange={(e) => change(i, { keep: e.target.checked })} aria-label={`Add ${f.name}`} />
                    <span className="min-w-0"><input className="w-full rounded-md bg-transparent py-1 text-[16px]" value={f.name} maxLength={60} onChange={(e) => change(i, { name: e.target.value })} aria-label="Name" />
                      {!f.sure && <span className="chip chip-warn">Not sure</span>} {f.use_soon && <span className="chip chip-warn">Use soon</span>}</span>
                    <input className="w-full rounded-md border bg-transparent px-2 py-1 text-[16px]" value={f.quantity} maxLength={40} placeholder="Amount" onChange={(e) => change(i, { quantity: e.target.value })} aria-label={`Amount of ${f.name}`} />
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex flex-wrap gap-2">
                <button className="btn btn-main" disabled={!kept || !!busy} onClick={save}>{busy === "saving" ? "Adding…" : `Add ${kept} ${kept === 1 ? "item" : "items"}`}</button>
                <button className="btn btn-plain" disabled={!!busy} onClick={() => setFound(null)}>Back to photos</button>
              </div>
            </>
          ) : (
            <>
              <h2 className="heading">Take a photo</h2>
              <p className="mt-1 text-[15px] leading-6 text-soft">The fridge, pantry shelves, shopping bags or a grocery receipt. Up to 4 photos.</p>
              {photos.length > 0 && (
                <ul className="mt-4 grid grid-cols-4 gap-2">
                  {photos.map((p, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <li key={p.url} className="relative"><img src={p.url} alt={`Photo ${i + 1}`} className="aspect-square w-full rounded-lg object-cover" />
                      <button aria-label={`Remove photo ${i + 1}`} disabled={!!busy} onClick={() => { URL.revokeObjectURL(p.url); setPhotos((all) => all.filter((x) => x !== p)); }}
                        className="absolute -right-2 -top-2 grid size-8 place-items-center rounded-full bg-ink text-paper"><X className="size-4" aria-hidden /></button></li>
                  ))}
                </ul>
              )}
              <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
              <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
              <div className="mt-5 flex flex-wrap gap-2">
                {photos.length > 0 && <button className="btn btn-main" disabled={!!busy} onClick={read}>{busy === "reading" ? <><LoaderCircle className="size-4 animate-spin" aria-hidden />Finding the food…</> : `Read ${photos.length === 1 ? "this photo" : "these photos"}`}</button>}
                {photos.length < MAX_PHOTOS && <>
                  <button className={`btn ${photos.length ? "btn-quiet" : "btn-main"} md:hidden`} disabled={!!busy} onClick={() => camera.current?.click()}><Camera className="size-4" aria-hidden />{photos.length ? "Another" : "Open camera"}</button>
                  <button className={`btn ${photos.length ? "btn-quiet" : "btn-quiet md:bg-ink md:text-paper"}`} disabled={!!busy} onClick={() => gallery.current?.click()}><Images className="size-4" aria-hidden />Choose photos</button>
                </>}
              </div>
              {busy === "reading" && <p role="status" className="mt-3 text-[15px] leading-6 text-soft">This takes about 20 seconds.</p>}
            </>
          )}
          {message && <p role={message.ok ? "status" : "alert"} className={`mt-4 rounded-xl px-4 py-2 text-[15px] leading-6 ${message.ok ? "chip-good" : "chip-bad"}`}>{message.text}</p>}
        </div>
      </div>
    </div>
  );
}
