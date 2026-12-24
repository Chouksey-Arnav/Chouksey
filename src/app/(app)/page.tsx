import Link from "next/link";
import { emailPlan } from "@/actions/plan";
import { ActionForm, Submit } from "@/components/form";
import { MealCard } from "@/components/meal";
import { NutritionPanel } from "@/components/nutrition";
import { allowedFoods, familyAllergens } from "@/lib/ai/planner";
import { requireMember } from "@/lib/auth";
import { formatDay } from "@/lib/dates";
import { FOOD } from "@/lib/foods";
import { coverage, gaps, portionsFor } from "@/lib/nutrition";
import { pantryKeys, shoppingNeeds } from "@/lib/pantry";
import { getFamily, getPantry, getPlanMeals, getSettings, getToday, getUpcomingMeals } from "@/lib/queries";

export default async function Meals({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const me = await requireMember();
  const [meals, today, familyRows, pantryRows, settings] = await Promise.all([getUpcomingMeals(), getToday(), getFamily(), getPantry(), getSettings()]);
  const family = [...familyRows], pantry = [...pantryRows], cook = me.role === "cook";
  const days = [...new Set(meals.map((m) => m.day))];

  if (!days.length) return (
    <section className="max-w-xl">
      <h1 className="title">{cook ? `Hi ${me.name}. Let’s plan the week.` : "No meals planned yet."}</h1>
      {cook ? (
        <>
          <ol className="mt-8 border-t">
            {[
              { done: family.length > 1, href: "/family", title: "Add the family", text: "Ages and allergies, so portions and nutrition are right." },
              { done: pantry.length >= 3, href: "/pantry", title: "Add what’s in the kitchen", text: "Take a photo of the fridge, or type a list." },
              { done: false, href: "/plan", title: "Make the plan", text: "Four meals a day, ready in about a minute." },
            ].map((s, i) => (
              <li key={s.href} className="border-b"><Link href={s.href} className="flex items-center gap-4 py-5 hover:bg-tint">
                <span className={`grid size-9 shrink-0 place-items-center rounded-full ${s.done ? "chip-good" : "bg-tint-2"}`}>{s.done ? "✓" : i + 1}</span>
                <span>{s.title}<span className="block text-[15px] leading-6 text-soft">{s.text}</span></span>
              </Link></li>
            ))}
          </ol>
        </>
      ) : <p className="mt-4 text-soft">The plan will show up here once it&rsquo;s ready. You can <Link className="underline underline-offset-4" href="/requests">ask for a dish</Link> while you wait.</p>}
    </section>
  );

  const asked = (await searchParams).day, day = asked && days.includes(asked) ? asked : days[0]!;
  const shown = meals.filter((m) => m.day === day);
  const planMeals = await getPlanMeals(shown[0]!.plan_id);
  const needsFor = (list: typeof shown) => shoppingNeeds(list.map((m) => ({ ...m, portions: portionsFor(family, m.slot) })), pantry, settings.staples, familyAllergens(family));
  const needs = needsFor([...meals]);
  // "To buy" on a day means it will have run out by then, not that the whole week needs more.
  const missing = new Set(needsFor(meals.filter((m) => m.day <= day)).foods.map((f) => f.key));
  const people = coverage(family, [...planMeals]);
  const nonVeg = pantry.some((p) => p.food_key && FOOD.get(p.food_key)?.nonveg);
  const allowed = new Set(allowedFoods({ family, pantry, allowNonVeg: nonVeg }).map((f) => f.key));
  const buying = needs.foods.length + needs.extras.length;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <h1 className="title">{day === today ? "Today’s meals" : `${formatDay(day, { weekday: "long" })}’s meals`}</h1>
        {cook && <Link href="/plan" className="btn btn-main">Plan more days</Link>}
      </div>
      <nav aria-label="Choose a day" className="-mx-5 mt-6 flex gap-1.5 overflow-x-auto px-5 pb-2 md:mx-0 md:px-0">
        {days.map((d) => (
          <Link key={d} href={`/?day=${d}`} scroll={false} aria-current={d === day ? "date" : undefined}
            className={`min-w-[68px] shrink-0 rounded-2xl px-3 py-2 text-center text-[13px] leading-5 ${d === day ? "bg-ink text-paper" : "bg-tint-2 hover:bg-tint-2"}`}>
            {d === today ? "Today" : formatDay(d, { weekday: "short" })}<span className="block text-[19px] leading-6">{formatDay(d, { day: "numeric" })}</span>
          </Link>
        ))}
      </nav>
      <div className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{shown.map((m) => <MealCard key={m.id} meal={m} missing={missing} />)}</div>

      {me.role !== "kid" && (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-y py-4">
            <p>{buying ? <>{buying} {buying === 1 ? "thing" : "things"} to buy for the days ahead.</> : "You have everything you need for the days ahead."}</p>
            <div className="flex flex-wrap gap-2">
              {buying > 0 && <Link href="/shopping" className="btn btn-quiet">See the shopping list</Link>}
              {cook && <ActionForm action={emailPlan} className="flex flex-wrap"><Submit className="btn btn-plain" busy="Sending…">Email this plan to everyone</Submit></ActionForm>}
            </div>
          </div>
          <NutritionPanel people={people} gaps={gaps(people, pantryKeys(pantry), allowed)} days={new Set(planMeals.map((m) => m.day)).size} />
        </>
      )}
    </>
  );
}
