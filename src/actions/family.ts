"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { isEmail, listedEmails, normalEmail, requireMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { ALLERGENS } from "@/lib/foods";
import { trySend } from "@/lib/mail";
import { isId } from "@/lib/queries";
import type { Result } from "./types";

const person = z.object({
  name: z.string().trim().min(1, "Add a name.").max(40, "That name is too long."),
  email: z.string().transform(normalEmail).refine((e) => !e || isEmail(e), "That doesn't look like an email address."),
  role: z.enum(["cook", "adult", "kid"], "Choose a role."),
  age: z.coerce.number("Add an age.").int().min(1, "Add an age.").max(110, "Check the age."),
  sex: z.enum(["female", "male", ""]).transform((s) => s || null),
  diet: z.enum(["veg", "egg", "nonveg"], "Choose what they eat."),
  allergies: z.array(z.enum(ALLERGENS)),
  dislikes: z.string().trim().max(300),
});

/** Everyone after the cook in COOK_EMAIL joins again by asking for a code, so removing them here alone wouldn't last. */
const listedInVercel = (email: string | null) => !!email && listedEmails().slice(1).includes(email);
const inVercel = (email: string) => `${email} is also listed in COOK_EMAIL in Vercel. Take it out there and redeploy first.`;

export async function savePerson(_: Result, form: FormData): Promise<Result> {
  const me = await requireMember("cook"), id = form.get("id");
  const parsed = person.safeParse({ ...Object.fromEntries(["name", "email", "role", "age", "sex", "diet", "dislikes"].map((k) => [k, form.get(k) ?? ""])), allergies: form.getAll("allergies") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]!.message };
  const p = { ...parsed.data, email: parsed.data.email || null }, sql = db();
  if (p.role === "cook" && !p.email) return { ok: false, message: "A cook needs an email address so they can sign in." };
  try {
    const problem = await sql.begin(async (tx) => {
      await tx`select 1 from settings where id = 1 for update`; // one family change at a time, so a cook always remains
      if (!isId(id)) { await tx`insert into members ${tx(p)}`; return null; }
      const [before] = await tx<{ email: string | null }[]>`select email from members where id = ${id}`;
      if (!before) return "That person is no longer in the list.";
      if (before.email !== p.email && listedInVercel(before.email)) return inVercel(before.email!);
      await tx`update members set ${tx({ ...p, needs_details: false })} where id = ${id}`;
      const [c] = await tx<{ n: number }[]>`select count(*)::int n from members where role = 'cook' and email is not null`;
      if (!c!.n) throw new LastCook();
      if (before.email !== p.email) await tx`delete from sessions where member_id = ${id}`; // a changed address must sign in again
      return null;
    });
    if (problem) return { ok: false, message: problem };
  } catch (e) {
    if (e instanceof LastCook) return { ok: false, message: "The family needs at least one cook. Make someone else a cook first." };
    if ((e as { code?: string }).code === "23505") return { ok: false, message: "Someone in the family already uses that email." };
    throw e;
  }
  revalidatePath("/", "layout");
  if (!isId(id) && p.email) after(() => trySend({
    to: p.email!, subject: "You're in the Chouksey Kitchen", heading: `Hi ${p.name}, you're in`,
    lines: [`${me.name} added you to the family kitchen. See what's cooking and ask for the dishes you'd like.`, `Sign in with this email address. There's no password: we email you a code.`],
    button: { label: "Open the kitchen", path: "/login" },
  }));
  return { ok: true, message: isId(id) ? "Saved." : `${p.name} was added.` };
}
class LastCook extends Error {}

export async function removePerson(_: Result, form: FormData): Promise<Result> {
  const me = await requireMember("cook"), id = form.get("id");
  if (!isId(id)) return { ok: false, message: "That person is no longer in the list." };
  if (id === me.id) return { ok: false, message: "You can't remove yourself. Ask another cook to do it." };
  const [person] = await db()<{ email: string | null }[]>`select email from members where id = ${id}`;
  if (person && listedInVercel(person.email)) return { ok: false, message: inVercel(person.email!) };
  await db()`delete from members where id = ${id}`;
  revalidatePath("/", "layout");
  return { ok: true, message: "" };
}

export async function saveSettings(_: Result, form: FormData): Promise<Result> {
  await requireMember("cook");
  const get = (k: string) => String(form.get(k) ?? "").trim().slice(0, 600);
  const timezone = get("timezone");
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }); } catch { return { ok: false, message: "Choose a time zone from the list." }; }
  if (!timezone) return { ok: false, message: "Choose a time zone from the list." };
  await db()`update settings set breakfast_favourites = ${get("breakfast_favourites")}, priorities = ${get("priorities")}, routine = ${get("routine")},
    staples = ${get("staples")}, timezone = ${timezone}, updated_at = now() where id = 1`;
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved. The next plan will use this." };
}
