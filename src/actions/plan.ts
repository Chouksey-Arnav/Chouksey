"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { familyAllergens, planMeals, plannable, allowedFoods, replanMeal, type NewMeal, type PlanInput } from "@/lib/ai/planner";
import { FriendlyError } from "@/lib/ai/providers";
import { writeRecipe } from "@/lib/ai/recipe";
import { requireMember } from "@/lib/auth";
import { addDays, daysBetween, formatDay, isDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { FOOD } from "@/lib/foods";
import { trySend } from "@/lib/mail";
import { portionsFor } from "@/lib/nutrition";
import { getFamily, getMeal, getPantry, getSettings, getToday, getUpcomingMeals, getWaitingRequests, isId } from "@/lib/queries";
import type { Result } from "./types";

const explain = (e: unknown): Result => {
  if (e instanceof FriendlyError) return { ok: false, message: e.message };
  console.error(e);
  return { ok: false, message: "Something went wrong and nothing was changed. Please try again." };
};

async function planInput(over: Partial<PlanInput> = {}): Promise<PlanInput> {
  const [family, pantry, settings] = await Promise.all([getFamily(), getPantry(), getSettings()]);
  const allowNonVeg = pantry.some((p) => p.food_key && FOOD.get(p.food_key)?.nonveg);
  return { family, pantry, settings, allowNonVeg, note: "", requests: [], ...over };
}

export async function makePlan(_: Result, form: FormData): Promise<Result> {
  const me = await requireMember("cook");
  const today = await getToday(), start = String(form.get("start") ?? ""), count = Number(form.get("days"));
  if (!isDay(start) || start < today || start > addDays(today, 14)) return { ok: false, message: "Choose a start day from today onwards." };
  if (!Number.isInteger(count) || count < 1 || count > 7) return { ok: false, message: "Choose between 1 and 7 days." };
  const pantry = await getPantry();
  if (pantry.length < 3) return { ok: false, message: "Add at least 3 things to the kitchen first, so there's something to cook with." };

  const sql = db();
  const lock = await sql`update settings set planning_since = now() where id = 1 and (planning_since is null or planning_since < now() - interval '5 minutes') returning id`;
  if (!lock.length) return { ok: false, message: "A plan is already being made. Give it a minute." };
  try {
    const end = addDays(start, count - 1), days = daysBetween(start, end);
    const note = String(form.get("note") ?? "").trim().slice(0, 500);
    const requests = await getWaitingRequests({ from: start, to: end });
    const input = await planInput({ note, requests: [...requests], allowNonVeg: form.get("nonveg") === "on" });
    const { meals, madeWith } = await planMeals(input, days);
    // The old plan stays untouched until the new one is complete, then both change together.
    await sql.begin(async (tx) => {
      await tx`delete from meals where day between ${start} and ${end}`;
      const [plan] = await tx<{ id: string }[]>`insert into plans (start_date, end_date, note, made_with, created_by) values (${start}, ${end}, ${note}, ${madeWith}, ${me.id}) returning id`;
      // Meals the cook declined or withdrew mid-planning must not come back through an old request id.
      const live = new Set((await tx<{ id: string }[]>`select id from requests where status = 'accepted'`).map((r) => r.id));
      for (const m of meals) await tx`insert into meals ${tx(row(m.request_id && !live.has(m.request_id) ? { ...m, request_id: null } : m, plan!.id))}`;
      await tx`delete from plans p where not exists (select 1 from meals where plan_id = p.id)`;
    });
  } catch (e) {
    return explain(e);
  } finally {
    await sql`update settings set planning_since = null where id = 1`;
  }
  revalidatePath("/", "layout");
  redirect(`/?day=${start}`);
}

const row = (m: NewMeal, plan_id: string) => ({
  plan_id, day: m.day, slot: m.slot, title: m.title, why: m.why, minutes: m.minutes,
  foods: db().json(m.foods), extras: m.extras, veg_swap: m.veg_swap, request_id: m.request_id,
});

async function replace(mealId: string, ask: Parameters<typeof replanMeal>[3], allowNonVeg?: boolean): Promise<Result> {
  const meal = await getMeal(mealId);
  if (!meal) return { ok: false, message: "That meal has changed. Refresh the page and try again." };
  if (meal.day < (await getToday())) return { ok: false, message: "That day has already passed." };
  try {
    const others = (await getUpcomingMeals()).filter((m) => m.id !== meal.id).map((m) => m.title);
    const input = await planInput(allowNonVeg === undefined ? {} : { allowNonVeg });
    if (ask.request && !plannable(ask.request, allowedFoods(input), familyAllergens(input.family)))
      return { ok: false, message: `“${ask.request.dish}” needs meat, fish or egg that isn't in the kitchen, or something a family member is allergic to.` };
    const next = await replanMeal(input, { day: meal.day, slot: meal.slot, currentTitle: meal.title }, others, ask);
    const saved = await db()`update meals set title = ${next.title}, why = ${next.why}, minutes = ${next.minutes}, foods = ${db().json(next.foods)},
      extras = ${next.extras}, veg_swap = ${next.veg_swap}, request_id = ${next.request_id}, recipe = null where id = ${meal.id} returning id`;
    if (!saved.length) return { ok: false, message: "That meal was replaced by a newer plan." };
    revalidatePath("/", "layout");
    return { ok: true, message: `Now it's ${next.title}.` };
  } catch (e) { return explain(e); }
}

export async function swapMeal(_: Result, form: FormData): Promise<Result> {
  await requireMember("cook");
  const id = form.get("id");
  return isId(id) ? replace(id, { hint: String(form.get("hint") ?? "").trim().slice(0, 200) }) : { ok: false, message: "That meal is no longer here." };
}

/** Puts an approved request straight into a meal that's already planned. */
export async function placeRequest(_: Result, form: FormData): Promise<Result> {
  await requireMember("cook");
  const id = form.get("id"), mealId = form.get("meal");
  if (!isId(id) || !isId(mealId)) return { ok: false, message: "Choose which meal to change." };
  const request = (await getWaitingRequests()).find((r) => r.id === id);
  if (!request) return { ok: false, message: "That request is already in the plan." };
  return replace(mealId, { request });
}

export async function makeRecipe(_: Result, form: FormData): Promise<Result> {
  await requireMember();
  const id = form.get("id"), meal = isId(id) ? await getMeal(id) : undefined;
  if (!meal) return { ok: false, message: "That meal has changed. Refresh the page and try again." };
  if (meal.recipe) return { ok: true, message: "" };
  try {
    const [family, settings] = await Promise.all([getFamily(), getSettings()]);
    const recipe = await writeRecipe(meal, portionsFor([...family], meal.slot), settings.staples, familyAllergens(family));
    // Only save if the meal is still the same dish we wrote the recipe for.
    await db()`update meals set recipe = ${db().json(recipe)} where id = ${meal.id} and title = ${meal.title}`;
    revalidatePath(`/meals/${meal.id}`);
    return { ok: true, message: "" };
  } catch (e) { return explain(e); }
}

export async function emailPlan(_: Result): Promise<Result> {
  await requireMember("cook");
  const [family, meals] = await Promise.all([getFamily(), getUpcomingMeals()]);
  const to = family.flatMap((m) => m.email ?? []);
  if (!meals.length) return { ok: false, message: "There's no plan to send yet." };
  const days = [...new Set(meals.map((m) => m.day))];
  const name = { breakfast: "Breakfast", lunch: "Lunch", snack: "Kids' snack", dinner: "Dinner" };
  after(async () => {
    for (const email of to) await trySend({
      to: email, subject: "This week's meals", heading: "This week's meals", button: { label: "Open the plan", path: "/" },
      lines: days.map((d) => `${formatDay(d, { weekday: "long", month: "short", day: "numeric" })} — ${meals.filter((m) => m.day === d).map((m) => `${name[m.slot]}: ${m.title}`).join(" · ")}`),
    });
  });
  return { ok: true, message: `Sending it to ${to.length} ${to.length === 1 ? "person" : "people"}.` };
}
