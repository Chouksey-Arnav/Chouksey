import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Touches the database and says whether it answered. Vercel calls this once a day (vercel.json)
 * because Supabase pauses free projects that go unused for about a week.
 */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const [row] = await db()`select id from settings`;
    if (!row) throw new Error("settings row is missing; has the migration been applied?");
    return Response.json({ ok: true }, { headers });
  } catch (e) {
    // The reason goes to the server log only. This address is public.
    console.error("Health check failed:", e instanceof Error ? e.message : e);
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
