import type { Metadata } from "next";
import Link from "next/link";
import { makePlan } from "@/actions/plan";
import { ActionForm, Submit } from "@/components/form";
import { PlanningStatus } from "@/components/planning";
import { requireMember } from "@/lib/auth";
import { addDays, daysBetween, formatDay } from "@/lib/dates";
import { FOOD } from "@/lib/foods";
import { getFamily, getPantry, getSettings, getToday, getUpcomingMeals, getWaitingRequests } from "@/lib/queries";

export const metadata: Metadata = { title: "Plan meals" };

export default async function PlanPage() {
  await requireMember("cook");
  const [today, pantry, family, settings, meals, requests] = await Promise.all([getToday(), getPantry(), getFamily(), getSettings(), getUpcomingMeals(), getWaitingRequests()]);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: settings.timezone, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const lastPlanned = meals.at(-1)?.day;
  const starts = daysBetween(today, addDays(today, 14));
  const wanted = lastPlanned ? addDays(lastPlanned, 1) : hour >= 15 ? addDays(today, 1) : today;
  const start = starts.includes(wanted) ? wanted : today;
  const nonVeg = pantry.filter((p) => p.food_key && FOOD.get(p.food_key)?.nonveg);
  const soon = pantry.filter((p) => p.use_soon);
  return (
    <div className="grid gap-12 lg:grid-cols-[7fr_5fr] lg:gap-20">
      <div>
        <h1 className="title">Plan the next few days</h1>
        <p className="mt-4 max-w-xl text-soft">Breakfast and dinner for everyone, lunch for the parents, and an evening snack for the kids.</p>
        <ActionForm action={makePlan} className="mt-8 grid max-w-xl gap-6"
          confirm={lastPlanned ? "If any of these days are already planned, their meals will be replaced. Continue?" : undefined}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-2">Start on
              <select name="start" className="field" defaultValue={start}>{starts.map((d) => <option key={d} value={d}>{d === today ? "Today, " : ""}{formatDay(d, { weekday: "long", month: "short", day: "numeric" })}</option>)}</select></label>
            <label className="grid gap-2">How many days
              <select name="days" className="field" defaultValue="7">{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n === 7 ? "7 days (a week)" : n === 1 ? "1 day" : `${n} days`}</option>)}</select></label>
          </div>
          <label className="grid gap-2">Anything special? <span className="-mt-2 text-[15px] leading-6 text-soft">Guests, a fast day, a busy evening, something to use up.</span>
            <textarea name="note" rows={3} maxLength={500} className="field" placeholder="Guests on Saturday. No onion or garlic on Tuesday." /></label>
          {nonVeg.length > 0 ? (
            <label className="card flex items-center gap-4 p-4"><input type="checkbox" name="nonveg" defaultChecked className="check" />
              <span>Include non-veg<span className="block text-[15px] leading-6 text-soft">You have {nonVeg.map((p) => p.name.toLowerCase()).join(", ")}. Each dish will come with a vegetarian version.</span></span></label>
          ) : <p className="text-[15px] leading-6 text-soft">This plan will be fully vegetarian. To include meat or fish, add it to the <Link href="/pantry" className="text-ink underline underline-offset-4">kitchen</Link> first.</p>}
          <PlanningStatus />
          <div><Submit busy="Making the plan…">Make the plan</Submit></div>
        </ActionForm>
      </div>
      <aside>
        <h2 className="heading">What it will use</h2>
        <dl className="mt-4 border-t [&>div]:border-b [&>div]:py-4 [&_dd]:text-[15px] [&_dd]:leading-6 [&_dd]:text-soft">
          <div><dt>{pantry.length} things in the kitchen</dt><dd>{soon.length ? `Using up first: ${soon.map((p) => p.name).join(", ")}` : "Nothing is marked to use soon."}</dd></div>
          <div><dt>{family.length} {family.length === 1 ? "person" : "people"}</dt><dd>{[...new Set(family.flatMap((f) => f.allergies))].join(", ") ? `Leaving out: ${[...new Set(family.flatMap((f) => f.allergies))].join(", ")}` : "No allergies listed."} {family.length === 1 && <Link href="/family" className="text-ink underline underline-offset-4">Add the family</Link>}</dd></div>
          <div><dt>{requests.length} approved {requests.length === 1 ? "request" : "requests"} waiting</dt><dd>{requests.map((r) => r.dish).join(", ") || "Requests you say yes to will be worked in."}</dd></div>
          <div><dt>Your priorities</dt><dd>{settings.priorities || "None written yet."} <Link href="/family#habits" className="text-ink underline underline-offset-4">Change</Link></dd></div>
        </dl>
      </aside>
    </div>
  );
}
