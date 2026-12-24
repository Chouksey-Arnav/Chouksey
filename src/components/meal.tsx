import Link from "next/link";
import { FOOD } from "@/lib/foods";
import type { Slot } from "@/lib/nutrition";
import type { Meal } from "@/lib/queries";

export const SLOT_NAME: Record<Slot, string> = { breakfast: "Breakfast", lunch: "Lunch", snack: "Evening snack", dinner: "Dinner" };
export const SLOT_FOR: Record<Slot, string> = { breakfast: "Everyone", lunch: "Parents", snack: "Kids", dinner: "Everyone" };
export const foodLabel = (key: string) => FOOD.get(key)?.label ?? key;

export const isNonVeg = (m: Pick<Meal, "foods">) => m.foods.some((f) => FOOD.get(f.food)?.nonveg);
export const hasEgg = (m: Pick<Meal, "foods">) => m.foods.some((f) => FOOD.get(f.food)?.egg);

export function MealCard({ meal, missing }: { meal: Meal; missing: Set<string> }) {
  // Main ingredients first; oil and ghee aren't interesting at a glance.
  const foods = meal.foods.filter((f) => FOOD.get(f.food)?.group !== "fat").slice(0, 4);
  return (
    <Link href={`/meals/${meal.id}`} className="card group flex flex-col p-2 hover:bg-tint-2">
      <div className={`panel panel-${meal.slot} pl-10 pt-10`}>
        <div className="min-h-[200px] rounded-tl-md bg-paper px-5 py-4">
          <p className="flex justify-between gap-2 text-[14px]"><span>{SLOT_NAME[meal.slot]}</span><span className="text-soft">{SLOT_FOR[meal.slot]}</span></p>
          <ul className="mt-2 divide-y divide-line/60 border-t border-line/60 text-[14px] leading-5 text-soft">
            {foods.map((f) => (
              <li key={f.food} className="flex items-center justify-between gap-2 py-1.5"><span className="truncate">{foodLabel(f.food).replace(/ \(.*\)/, "")}</span>
                {missing.has(f.food) && <span className="chip chip-warn shrink-0 !text-[12px] !leading-4">To buy</span>}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="flex flex-1 flex-col px-4 pb-4 pt-4">
        <h3 className="font-serif text-[24px] leading-[30px] tracking-tight">{meal.title}</h3>
        <p className="mt-1.5 text-[15px] leading-6 text-soft">{meal.why}</p>
        <p className="mt-auto flex flex-wrap gap-1.5 pt-3">
          <span className="chip">{meal.minutes} min</span>
          {isNonVeg(meal) && <span className="chip chip-bad">Non-veg</span>}
          {hasEgg(meal) && <span className="chip chip-warn">Has egg</span>}
          {meal.requested_by && <span className="chip chip-good">{meal.requested_by} asked for this</span>}
        </p>
      </div>
    </Link>
  );
}
