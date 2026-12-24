import { FriendlyError } from "@/lib/ai/providers";
import { readPhotos } from "@/lib/ai/scan";
import { currentMember } from "@/lib/auth";

export const maxDuration = 200;
const MAX_TOTAL = 4_200_000; // Vercel refuses request bodies over 4.5 MB
const say = (message: string, status: number) => Response.json({ message }, { status });

/** True file type from the first bytes; the browser's label can't be trusted. */
function imageType(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

/** Reads kitchen photos with Gemini. Photos are held in memory only and never stored. */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))) return say("Not allowed.", 403);
  const me = await currentMember();
  if (!me) return say("Please sign in again.", 401);
  if (me.role === "kid") return say("Ask a parent to add food to the kitchen.", 403);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_TOTAL) return say("Those photos are too large. Try fewer at once.", 413);

  let files: File[];
  try { files = (await req.formData()).getAll("photos").filter((f) => f instanceof File); } catch { return say("The photos didn't arrive. Try again.", 400); }
  if (!files.length || files.length > 4) return say("Send between 1 and 4 photos.", 400);
  const images = [];
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer()), mime = imageType(bytes);
    if (!mime) return say("One of those isn't a photo we can read.", 400);
    images.push({ mime, base64: Buffer.from(bytes).toString("base64") });
  }
  try {
    const { items } = await readPhotos(images);
    return Response.json({ items });
  } catch (e) {
    if (e instanceof FriendlyError) return say(e.message, 503);
    console.error(e);
    return say("Something went wrong reading the photos. Please try again.", 500);
  }
}
