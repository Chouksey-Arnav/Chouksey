import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { makeRecipe, swapMeal } from "@/actions/plan";
import { ActionForm, Submit } from "@/components/form";
import { foodLabel, hasEgg, isNonVeg, SLOT_FOR, SLOT_NAME } from "@/components/meal";
import { requireMember } from "@/lib/auth";
import { formatDay } from "@/lib/dates";
import { nutritionOf, portionsFor } from "@/lib/nutrition";
import { pantryKeys, prettyGrams, stapleKeys } from "@/lib/pantry";
import { getFamily, getMeal, getPantry, getSettings, getToday } from "@/lib/queries";

export const metadata: Metadata = { title: "Meal" };

export default async function MealPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMember();
  const meal = await getMeal((await params).id);
  if (!meal) notFound();
  const [family, pantry, settings, today] = await Promise.all([getFamily(), getPantry(), getSettings(), getToday()]);
  const portions = portionsFor([...family], meal.slot) || 1;
  const home = new Set([...pantryKeys(pantry), ...stapleKeys(settings.staples)]);
  const n = nutritionOf(meal.foods);
  return (
    <>
      <Link href={`/?day=${meal.day}`} className="btn btn-plain -ml-4"><ArrowLeft className="size-4" aria-hidden />{formatDay(meal.day, { weekday: "long" })}</Link>
      <div className="mt-4 grid gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <p className="text-soft">{SLOT_NAME[meal.slot]}, for {SLOT_FOR[meal.slot].toLowerCase()}</p>
          <h1 className="title mt-1">{meal.title}</h1>
          <p className="mt-4 text-soft">{meal.why}</p>
          <p className="mt-4 flex flex-wrap gap-1.5">
            <span className="chip">{meal.minutes} min</span><span className="chip">{Math.round(n.kcal / 10) * 10} kcal per adult</span><span className="chip">{Math.round(n.protein)} g protein</span>
            {isNonVeg(meal) && <span className="chip chip-bad">Non-veg</span>}{hasEgg(meal) && <span className="chip chip-warn">Has egg</span>}
            {meal.requested_by && <span className="chip chip-good">{meal.requested_by} asked for this</span>}
          </p>
          {meal.veg_swap && <p className="card mt-6 p-5"><span className="block">Vegetarian version</span><span className="text-soft">{meal.veg_swap}</span></p>}

          <h2 className="heading mt-12">How to cook it</h2>
          {meal.recipe ? (
            <>
              {meal.recipe.ahead && <p className="card mt-4 p-5"><span className="block">Do ahead</span><span className="text-soft">{meal.recipe.ahead}</span></p>}
              <ol className="mt-4 border-t">{meal.recipe.steps.map((s, i) => <li key={i} className="flex gap-4 border-b py-4"><span className="w-6 shrink-0 font-serif text-xl text-soft">{i + 1}</span><span>{s.replace(/^\s*(step\s*)?\d+[.):]\s*/i, "")}</span></li>)}</ol>
              {meal.recipe.tip && <p className="mt-4 text-soft"><span className="text-ink">Tip:</span> {meal.recipe.tip}</p>}
            </>
          ) : (
            <ActionForm action={makeRecipe} className="mt-4"><input type="hidden" name="id" value={meal.id} /><Submit busy="Writing the recipe…">Show the recipe</Submit></ActionForm>
          )}
        </div>
        <div>
          <div className="card p-2">
            <div className={`panel panel-${meal.slot} pl-8 pt-8 md:pl-14 md:pt-14`}>
              <div className="rounded-tl-lg bg-paper p-6">
                <h2 className="text-lg">Ingredients</h2>
                <p className="text-[14px] leading-6 text-soft">Raw amounts for everyone eating this meal</p>
                <ul className="mt-3 divide-y border-t">
                  {meal.foods.map((f) => (
                    <li key={f.food} className="flex items-center justify-between gap-3 py-2.5">
                      <span>{foodLabel(f.food)}{!home.has(f.food) && <span className="chip chip-warn ml-2">To buy</span>}</span>
                      <span className="whitespace-nowrap tabular-nums text-soft">{prettyGrams(f.grams * portions)}</span></li>
                  ))}
                  {meal.extras.map((e) => <li key={e} className="py-2.5">{e}</li>)}
                </ul>
              </div>
            </div>
          </div>
          {me.role === "cook" && meal.day >= today && (
            <section className="mt-10 border-t pt-6">
              <h2 className="heading">Want something else?</h2>
              <ActionForm action={swapMeal} className="mt-4 grid gap-3">
                <input type="hidden" name="id" value={meal.id} />
                <label className="grid gap-2">What would you prefer? <span className="-mt-2 text-[15px] leading-6 text-soft">You can leave this empty for a surprise.</span>
                  <input name="hint" maxLength={200} className="field" placeholder="Something quicker, with paneer" /></label>
                <div><Submit className="btn btn-quiet" busy="Finding another dish…">Change this meal</Submit></div>
              </ActionForm>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
