"use server";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { requireMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { trySend } from "@/lib/mail";
import { getFamily, isId } from "@/lib/queries";
import type { Result } from "./types";

const text = (form: FormData, key: string, max: number) => String(form.get(key) ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export async function askForDish(_: Result, form: FormData): Promise<Result> {
  const me = await requireMember(), sql = db(), family = await getFamily();
  const dish = text(form, "dish", 80), note = text(form, "note", 300);
  if (dish.length < 2) return { ok: false, message: "Write the name of the dish you'd like." };
  // Parents can ask on behalf of a child who has no email; kids can only ask for themselves.
  const forId = form.get("for");
  const person = me.role !== "kid" && isId(forId) ? family.find((m) => m.id === forId) : family.find((m) => m.id === me.id);
  if (!person) return { ok: false, message: "That person isn't in the family list any more." };
  const [n] = await sql<{ waiting: number; same: number }[]>`select count(*)::int waiting, (count(*) filter (where lower(dish) = ${dish.toLowerCase()}))::int same
    from requests where member_id = ${person.id} and status = 'pending'`;
  if (n!.same) return { ok: false, message: "That dish has already been asked for. It's waiting for an answer." };
  if (n!.waiting >= 5) return { ok: false, message: "5 requests are already waiting. Let those be answered first." };
  await sql`insert into requests (member_id, dish, note) values (${person.id}, ${dish}, ${note})`;
  revalidatePath("/", "layout");
  after(async () => {
    for (const cook of family.filter((m) => m.role === "cook" && m.email && m.id !== me.id)) await trySend({
      to: cook.email!, subject: `${person.name} would like ${dish}`, heading: `${person.name} would like ${dish}`,
      lines: note ? [`“${note}”`] : [], button: { label: "Say yes or no", path: "/requests" },
    });
  });
  return { ok: true, message: "Sent. You'll see the answer here." };
}

export async function withdrawRequest(_: Result, form: FormData): Promise<Result> {
  const me = await requireMember(), id = form.get("id");
  if (!isId(id)) return { ok: false, message: "That request is no longer here." };
  const gone = await db()`delete from requests where id = ${id} and status = 'pending' and (member_id = ${me.id} or ${me.role !== "kid"}) returning id`;
  revalidatePath("/", "layout");
  return gone.length ? { ok: true, message: "" } : { ok: false, message: "That one has already been answered." };
}

export async function answerRequest(_: Result, form: FormData): Promise<Result> {
  const me = await requireMember("cook"), id = form.get("id"), intent = form.get("intent");
  if (!isId(id) || (intent !== "accepted" && intent !== "declined")) return { ok: false, message: "That request is no longer here." };
  const reply = text(form, "reply", 300);
  // "where status = 'pending'" makes the first answer win if two people press at once.
  const [r] = await db()<{ dish: string; name: string; email: string | null; member_id: string }[]>`
    update requests r set status = ${intent}, reply = ${reply}, decided_by = ${me.id}, decided_at = now() from members m
    where r.id = ${id} and r.status = 'pending' and m.id = r.member_id returning r.dish, m.name, m.email, r.member_id`;
  revalidatePath("/", "layout");
  if (!r) return { ok: false, message: "That one has already been answered." };
  if (r.email && r.member_id !== me.id) after(() => trySend({
    to: r.email!, subject: intent === "accepted" ? `Yes to ${r.dish}` : `Not this time: ${r.dish}`,
    heading: intent === "accepted" ? `${me.name} said yes to ${r.dish}` : `Not this time: ${r.dish}`,
    lines: [...(reply ? [`“${reply}”`] : []), intent === "accepted" ? "It will go into the meal plan." : "You can ask for something else any time."],
    button: { label: "Open requests", path: "/requests" },
  }));
  return { ok: true, message: "" };
}
