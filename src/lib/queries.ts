import "server-only";
import { cache } from "react";
import { db } from "./db";
import { todayIn } from "./dates";
import type { Recipe } from "./ai/recipe";
import type { PlanFamilyMember, PlanInput } from "./ai/planner";
import type { PantryItem } from "./pantry";
import type { Portion, Slot } from "./nutrition";

export type Member = PlanFamilyMember & { email: string | null; needs_details: boolean };
export type Settings = PlanInput["settings"] & { timezone: string };
export type Meal = {
  id: string; plan_id: string; day: string; slot: Slot; title: string; why: string; minutes: number; foods: Portion[]; extras: string[];
  veg_swap: string; request_id: string | null; recipe: Recipe | null; requested_by: string | null;
};
export type Request = {
  id: string; member_id: string; member: string; dish: string; note: string; status: "pending" | "accepted" | "declined";
  reply: string; created_at: Date; day: string | null; slot: Slot | null;
};

export const getFamily = cache(async () => db()<Member[]>`
  select id, name, email, role, age, sex, diet, allergies, dislikes, needs_details from members order by array_position(array['cook','adult','kid'], role), created_at`);
/** Names of people whose age and allergies nobody has filled in. Cooking for them would be guessing. */
export const missingDetails = (family: readonly Member[]) => family.filter((m) => m.needs_details).map((m) => m.name).join(", ");
export const getSettings = cache(async () => (await db()<Settings[]>`
  select breakfast_favourites, priorities, routine, staples, timezone from settings where id = 1`)[0]!);
export const getPantry = cache(async () => db()<PantryItem[]>`select id, name, quantity, food_key, use_soon from pantry_items order by use_soon desc, lower(name)`);
export const getToday = cache(async () => todayIn((await getSettings()).timezone));

const mealColumns = () => db()`m.id, m.plan_id, m.day, m.slot, m.title, m.why, m.minutes, m.foods, m.extras, m.veg_swap, m.request_id, m.recipe, p.name as requested_by`;
const mealSource = () => db()`meals m left join requests r on r.id = m.request_id left join members p on p.id = r.member_id`;
const bySlot = () => db()`m.day, array_position(array['breakfast','lunch','snack','dinner'], m.slot)`;

export const getUpcomingMeals = cache(async () => db()<Meal[]>`select ${mealColumns()} from ${mealSource()} where m.day >= ${await getToday()} order by ${bySlot()}`);
export const getPlanMeals = cache(async (planId: string) => db()<Meal[]>`select ${mealColumns()} from ${mealSource()} where m.plan_id = ${planId} order by ${bySlot()}`);
export const isId = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
export const getMeal = async (id: string) => isId(id) ? (await db()<Meal[]>`select ${mealColumns()} from ${mealSource()} where m.id = ${id}`)[0] : undefined;

export const getRequests = cache(async () => db()<Request[]>`
  select r.id, r.member_id, p.name as member, r.dish, r.note, r.status, r.reply, r.created_at, m.day, m.slot
  from requests r join members p on p.id = r.member_id
  left join lateral (select day, slot from meals where request_id = r.id order by day desc limit 1) m on true
  order by (r.status = 'pending') desc, r.created_at desc limit 60`);

/** Approved requests that no meal has used yet, ignoring days that are about to be replanned. */
export const getWaitingRequests = async (replacing?: { from: string; to: string }) => db()<{ id: string; dish: string; note: string }[]>`
  select id, dish, note from requests r where status = 'accepted' and not exists (
    select 1 from meals where request_id = r.id and not (day between ${replacing?.from ?? "0001-01-01"} and ${replacing?.to ?? "0001-01-01"})
  ) order by decided_at limit 20`;
