import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { cache } from "react";
import { db } from "./db";
import { env } from "./env";
import { sendMail, trySend } from "./mail";
import type { Role } from "./nutrition";

const COOKIE = "kitchen_session", SESSION_DAYS = 90, CODE_MINUTES = 10, MAX_ATTEMPTS = 5;

export type Me = { id: string; name: string; email: string | null; role: Role };
export const normalEmail = (s: unknown) => String(s ?? "").trim().toLowerCase().slice(0, 200);
export const isEmail = (s: string) => /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(s);

const hashCode = (email: string, code: string) => createHmac("sha256", env("AUTH_SECRET")).update(`${email}:${code}`).digest("hex");
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** COOK_EMAIL holds the cook's address, optionally followed by the rest of the family's, separated by commas. */
export const listedEmails = () => [...new Set(env("COOK_EMAIL").split(/[\s,;]+/).map(normalEmail).filter(isEmail))];

/**
 * People listed in COOK_EMAIL join the first time any of them asks for a code; the cook can add others in the app.
 * Vercel only knows their address, so they are marked "needs_details" and no meals are planned until the cook
 * has filled in ages and allergies.
 */
async function findMember(email: string) {
  const sql = db();
  const listed = listedEmails(), cook = listed[0]!;
  if (listed.includes(email)) {
    await sql`insert into members (name, email, role, age, sex, needs_details) select 'Mom', ${cook}, 'cook', 40, 'female', true
      where not exists (select 1 from members where role = 'cook') on conflict (email) do nothing`;
    // The first address too: if the family already has a cook, that person joins as a parent.
    for (const other of listed) {
      const name = other.split("@")[0]!.slice(0, 40);
      await sql`insert into members (name, email, role, age, needs_details) values (${name}, ${other}, 'adult', 30, true) on conflict (email) do nothing`;
    }
  }
  const [m] = await sql<{ id: string }[]>`select id from members where email = ${email}`;
  return m;
}

export type CodeResult = { ok: true } | { ok: false; message: string };

export async function sendCode(email: string): Promise<CodeResult> {
  if (!isEmail(email)) return { ok: false, message: "That doesn't look like an email address." };
  const sql = db(), head = await headers();
  const ip = head.get("x-real-ip") ?? head.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  await sql`delete from login_codes where created_at < now() - interval '2 days'`;
  await sql`delete from sessions where expires_at < now()`;

  const member = await findMember(email);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  // Limits apply to every address, known or not, and a lock stops parallel requests slipping past them.
  let tellStranger = false, rowId = "";
  const refused = await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${"code:" + email}))`;
    // Strangers share one daily allowance, so they also share one lock.
    if (!member) await tx`select pg_advisory_xact_lock(hashtext('strangers'))`;
    const [n] = await tx<{ recent: number; last_hour: number; by_ip: number; told: number; told_all: number }[]>`select
      (select count(*)::int from login_codes where email = ${email} and created_at > now() - interval '40 seconds') as recent,
      (select count(*)::int from login_codes where email = ${email} and created_at > now() - interval '1 hour') as last_hour,
      (select count(*)::int from login_codes where ip = ${ip} and created_at > now() - interval '1 hour') as by_ip,
      (select count(*)::int from login_codes where email = ${email} and told and created_at > now() - interval '1 hour') as told,
      (select count(*)::int from login_codes where told and created_at > now() - interval '1 day') as told_all`;
    if (n!.recent) return "A code was just sent. Give it a minute, and check spam too.";
    if (n!.last_hour >= 6 || n!.by_ip >= 25) return "Too many codes asked for. Try again in an hour.";
    // Anyone can type anyone's address here, so these stay rare: one an hour per address, 20 a day in all.
    // Only emails count, not attempts, or repeated attempts would use up the allowance.
    tellStranger = !member && !n!.told && n!.told_all < 20;
    const [row] = await tx<{ id: string }[]>`insert into login_codes (email, ip, code_hash, told, expires_at)
      values (${email}, ${ip}, ${member ? hashCode(email, code) : null}, ${tellStranger}, now() + ${`${CODE_MINUTES} minutes`}::interval) returning id`;
    rowId = row!.id;
    return null;
  });
  if (refused) return { ok: false, message: refused };
  if (!member) {
    // The screen says the same as for family; only the owner of the inbox finds out. Sent afterwards, so timing gives nothing away.
    if (tellStranger) after(async () => {
      const sent = await trySend({
        to: email, subject: "This email isn't in the Chouksey Kitchen family", heading: "You're not in the family list yet",
        lines: ["Someone tried to sign in to Chouksey Kitchen with this email address, but it isn't in the family list, so there is no code.",
          "If that was you, ask the family's cook to add this address on the Family page, or sign in with the address they added. If it wasn't you, you can ignore this email."],
      });
      // An email that never went out shouldn't use up the allowance.
      if (!sent) await sql`update login_codes set told = false where id = ${rowId}`;
    });
    return { ok: true };
  }

  try {
    await sendMail({
      to: email, subject: `${code} is your Chouksey Kitchen code`, heading: "Your sign-in code", big: code,
      lines: [`It works for ${CODE_MINUTES} minutes. If you didn't ask for it, you can ignore this email.`],
    });
    return { ok: true };
  } catch (e) {
    console.error("Sign-in email failed:", e instanceof Error ? e.message : e);
    await sql`delete from login_codes where email = ${email} and code_hash = ${hashCode(email, code)}`;
    return { ok: false, message: "We couldn't send the email. The email settings need checking." };
  }
}

export async function checkCode(email: string, code: string): Promise<CodeResult> {
  const wrong: CodeResult = { ok: false, message: "That code isn't right, or it has expired. Check the newest email." };
  if (!/^\d{6}$/.test(code)) return { ok: false, message: "Enter the 6 numbers from the email." };
  const sql = db();
  // Counting the attempt and reading the code is one statement, so guesses can't race the limit.
  const [row] = await sql<{ id: string; code_hash: string | null }[]>`
    update login_codes set attempts = attempts + 1
    where id = (select id from login_codes where email = ${email} order by created_at desc, id desc limit 1)
      and consumed_at is null and expires_at > now() and attempts < ${MAX_ATTEMPTS}
    returning id, code_hash`;
  if (!row?.code_hash) return wrong;
  if (!timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(hashCode(email, code)))) return wrong;
  const token = randomBytes(32).toString("base64url");
  const signedIn = await sql.begin(async (tx) => {
    const used = await tx`update login_codes set consumed_at = now() where id = ${row.id} and consumed_at is null returning id`;
    if (!used.length) return false;
    const made = await tx`insert into sessions (token_hash, member_id, expires_at)
      select ${hashToken(token)}, id, now() + ${`${SESSION_DAYS} days`}::interval from members where email = ${email} returning member_id`;
    return made.length > 0;
  });
  if (!signedIn) return wrong;
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES, path: "/", maxAge: SESSION_DAYS * 86400,
  });
  return { ok: true };
}

export const currentMember = cache(async (): Promise<Me | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [m] = await db()<Me[]>`select m.id, m.name, m.email, m.role from sessions s join members m on m.id = s.member_id
    where s.token_hash = ${hashToken(token)} and s.expires_at > now()`;
  return m ?? null;
});

/** Every page and every action calls this itself; nothing relies on the layout having checked. */
export async function requireMember(...roles: Role[]): Promise<Me> {
  const me = await currentMember();
  if (!me) redirect("/login");
  if (roles.length && !roles.includes(me.role)) redirect("/");
  return me;
}

export async function signOut() {
  const jar = await cookies(), token = jar.get(COOKIE)?.value;
  if (token) await db()`delete from sessions where token_hash = ${hashToken(token)}`;
  jar.delete(COOKIE);
}
