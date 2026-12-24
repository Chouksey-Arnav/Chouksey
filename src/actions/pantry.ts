"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { FOOD, matchFood } from "@/lib/foods";
import { parseList } from "@/lib/pantry";
import { isId } from "@/lib/queries";
import type { Result } from "./types";

type Item = { name: string; quantity: string; use_soon?: boolean };

async function save(items: Item[], source: "typed" | "photo" | "shopping", memberId: string) {
  // One statement per call: names already in the kitchen are updated rather than duplicated.
  const unique = new Map(items.map((i) => [i.name.toLowerCase(), i]));
  const rows = [...unique.values()].map((i) => ({
    name: i.name, quantity: i.quantity, food_key: matchFood(i.name)?.key ?? null, use_soon: i.use_soon ?? false, source, added_by: memberId,
  }));
  if (!rows.length) return 0;
  const sql = db();
  await sql`insert into pantry_items ${sql(rows)} on conflict (lower(name)) do update set
    quantity = case when excluded.quantity = '' then pantry_items.quantity else excluded.quantity end,
    use_soon = excluded.use_soon or pantry_items.use_soon, source = excluded.source, added_by = excluded.added_by`;
  revalidatePath("/", "layout");
  return rows.length;
}

export async function addItems(_: Result, form: FormData): Promise<Result> {
  const me = await requireMember("cook", "adult");
  const items = parseList(String(form.get("list") ?? "").slice(0, 6000));
  if (!items.length) return { ok: false, message: "Type at least one item, like “2 kg potatoes, bhindi, paneer”." };
  const n = await save(items, "typed", me.id);
  return { ok: true, message: `Added ${n} ${n === 1 ? "item" : "items"}.` };
}

const scanned = z.array(z.object({ name: z.string().trim().min(1).max(60), quantity: z.string().trim().max(40), use_soon: z.boolean() })).min(1).max(100);
export async function addScanned(input: unknown): Promise<Result> {
  const me = await requireMember("cook", "adult");
  const items = scanned.safeParse(input);
  if (!items.success) return { ok: false, message: "Choose at least one item, and check that none of the names are empty." };
  const n = await save(items.data, "photo", me.id);
  return { ok: true, message: `Added ${n} ${n === 1 ? "item" : "items"} to the kitchen.` };
}

export async function editItem(_: Result, form: FormData): Promise<Result> {
  await requireMember("cook", "adult");
  const id = form.get("id"), intent = form.get("intent"), sql = db();
  if (!isId(id)) return { ok: false, message: "That item is no longer here." };
  if (intent === "remove") await sql`delete from pantry_items where id = ${id}`;
  else if (intent === "soon") await sql`update pantry_items set use_soon = not use_soon where id = ${id}`;
  else await sql`update pantry_items set quantity = ${String(form.get("quantity") ?? "").trim().slice(0, 40)} where id = ${id}`;
  revalidatePath("/", "layout");
  return { ok: true, message: "" };
}

export async function clearPantry(_: Result): Promise<Result> {
  await requireMember("cook", "adult");
  await db()`delete from pantry_items`;
  revalidatePath("/", "layout");
  return { ok: true, message: "The list is empty. Add this week's food." };
}

/** Ticking something off the shopping list puts it in the kitchen. */
export async function gotIt(_: Result, form: FormData): Promise<Result> {
  const me = await requireMember("cook", "adult");
  const key = form.get("key"), sql = db();
  if (typeof key === "string" && FOOD.has(key)) {
    // Clear old amounts so a topped-up item isn't still counted as running short.
    const had = await sql`update pantry_items set quantity = '' where food_key = ${key} returning id`;
    if (!had.length) await save([{ name: FOOD.get(key)!.label, quantity: "" }], "shopping", me.id);
    revalidatePath("/", "layout");
  } else {
    const name = String(form.get("name") ?? "").trim().slice(0, 60);
    if (!name) return { ok: false, message: "That item is no longer on the list." };
    await save([{ name, quantity: "" }], "shopping", me.id);
  }
  return { ok: true, message: "" };
}
