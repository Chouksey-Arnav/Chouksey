import type { Metadata } from "next";
import Link from "next/link";
import { gotIt } from "@/actions/pantry";
import { ActionForm, Submit } from "@/components/form";
import { familyAllergens } from "@/lib/ai/planner";
import { requireMember } from "@/lib/auth";
import { formatDay } from "@/lib/dates";
import { portionsFor } from "@/lib/nutrition";
import { prettyGrams, shoppingNeeds } from "@/lib/pantry";
import { getFamily, getPantry, getSettings, getUpcomingMeals } from "@/lib/queries";

export const metadata: Metadata = { title: "Shopping" };
const used = (meals: string[]) => `For ${meals.slice(0, 2).join(", ")}${meals.length > 2 ? ` and ${meals.length - 2} more` : ""}`;

export default async function Shopping() {
  await requireMember("cook", "adult");
  const [meals, family, pantry, settings] = await Promise.all([getUpcomingMeals(), getFamily(), getPantry(), getSettings()]);
  const needs = shoppingNeeds(meals.map((m) => ({ ...m, portions: portionsFor([...family], m.slot) })), [...pantry], settings.staples, familyAllergens(family));
  const row = "flex items-center justify-between gap-4 py-4";
  const got = <Submit className="btn btn-quiet" busy="Adding…">Got it</Submit>;
  return (
    <div className="max-w-2xl">
      <h1 className="title">Shopping list</h1>
      {!meals.length ? <p className="mt-4 text-soft">Once there&rsquo;s a <Link href="/" className="text-ink underline underline-offset-4">meal plan</Link>, everything it needs that you don&rsquo;t have will show up here.</p>
        : !needs.foods.length && !needs.extras.length ? <p className="mt-4 text-soft">You have everything for the planned meals.</p> : (
          <>
            <p className="mt-4 text-soft">Everything missing for meals up to {formatDay(meals.at(-1)!.day, { weekday: "long", month: "short", day: "numeric" })}. Tap &ldquo;Got it&rdquo; and it moves to your kitchen.</p>
            <ul className="mt-8 divide-y border-y">
              {needs.foods.map((f) => (
                <li key={f.key}><ActionForm action={gotIt} showOk={false} className={row}>
                  <input type="hidden" name="key" value={f.key} />
                  <span>{f.label} <span className="whitespace-nowrap text-soft">about {prettyGrams(f.have ? f.grams - f.have : f.grams)}{f.have ? " more" : ""}</span>
                    <span className="block text-[15px] leading-6 text-soft">{f.have ? `You have about ${prettyGrams(f.have)}. ` : ""}{used(f.meals)}</span>
                    {f.swap && <span className="block text-[15px] leading-6 text-soft">Can&rsquo;t get it? Use the {f.swap.toLowerCase()} you have.</span>}</span>{got}
                </ActionForm></li>
              ))}
              {needs.extras.map((e) => (
                <li key={e.name}><ActionForm action={gotIt} showOk={false} className={row}>
                  <input type="hidden" name="name" value={e.name} /><span>{e.name}<span className="block text-[15px] leading-6 text-soft">{used(e.meals)}</span></span>{got}
                </ActionForm></li>
              ))}
            </ul>
            <p className="mt-6 text-[15px] leading-6 text-soft">We assume you always have: {settings.staples}. <Link href="/family#habits" className="text-ink underline underline-offset-4">Change this</Link></p>
          </>
        )}
    </div>
  );
}
