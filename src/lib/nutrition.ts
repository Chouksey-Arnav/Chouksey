import { FOOD, FOODS, NUTRIENTS, type Food, type Nutrient, type Nutrition } from "./foods";

export type Slot = "breakfast" | "lunch" | "snack" | "dinner";
export const SLOTS: Slot[] = ["breakfast", "lunch", "snack", "dinner"];
export type Role = "cook" | "adult" | "kid";
export type Eater = { id: string; name: string; role: Role; age: number; sex: "female" | "male" | null; diet: "veg" | "egg" | "nonveg" };
export type Portion = { food: string; grams: number };

export const LABEL: Record<Nutrient, { name: string; unit: string }> = {
  kcal: { name: "Energy", unit: "kcal" }, protein: { name: "Protein", unit: "g" }, fibre: { name: "Fibre", unit: "g" },
  iron: { name: "Iron", unit: "mg" }, calcium: { name: "Calcium", unit: "mg" }, vitC: { name: "Vitamin C", unit: "mg" },
  vitA: { name: "Vitamin A", unit: "µg" }, folate: { name: "Folate", unit: "µg" }, b12: { name: "Vitamin B12", unit: "µg" },
  zinc: { name: "Zinc", unit: "mg" },
};

/** Breakfast and dinner are for everyone, lunch is for the parents, the evening snack is for the kids. */
export const eatsSlot = (role: Role, slot: Slot) => slot === "breakfast" || slot === "dinner" || (slot === "lunch") === (role !== "kid");

/** Plate size compared with one adult serving. */
export const portionOf = (p: Pick<Eater, "role" | "age">) =>
  p.role !== "kid" || p.age >= 13 ? 1 : p.age >= 10 ? 0.9 : p.age >= 7 ? 0.75 : p.age >= 4 ? 0.6 : 0.45;

export const portionsFor = (family: Eater[], slot: Slot) =>
  family.filter((p) => eatsSlot(p.role, slot)).reduce((sum, p) => sum + portionOf(p), 0);

/**
 * Daily needs: US Dietary Reference Intakes (RDA, or AI for fibre) by age and sex; energy is for a
 * moderately active person. Order follows NUTRIENTS. Where sex isn't given the higher need is used.
 */
const DRI: [maxAge: number, female: number[], male: number[]][] = [
  [3, [1000, 13, 19, 7, 700, 15, 300, 150, 0.9, 3], [1000, 13, 19, 7, 700, 15, 300, 150, 0.9, 3]],
  [8, [1400, 19, 25, 10, 1000, 25, 400, 200, 1.2, 5], [1500, 19, 25, 10, 1000, 25, 400, 200, 1.2, 5]],
  [13, [1800, 34, 26, 8, 1300, 45, 600, 300, 1.8, 8], [2000, 34, 31, 8, 1300, 45, 600, 300, 1.8, 8]],
  [18, [2000, 46, 26, 15, 1300, 65, 700, 400, 2.4, 9], [2600, 52, 38, 11, 1300, 75, 900, 400, 2.4, 11]],
  [50, [2000, 46, 25, 18, 1000, 75, 700, 400, 2.4, 8], [2500, 56, 38, 8, 1000, 90, 900, 400, 2.4, 11]],
  [200, [1800, 46, 21, 8, 1200, 75, 700, 400, 2.4, 8], [2200, 56, 30, 8, 1000, 90, 900, 400, 2.4, 11]],
];

export function dailyNeeds(p: Pick<Eater, "age" | "sex" | "diet">): Nutrition {
  const [, f, m] = DRI.find(([max]) => p.age <= max)!;
  const need = Object.fromEntries(NUTRIENTS.map((n, i) => [n, p.sex === "female" ? f[i]! : p.sex === "male" ? m[i]! : Math.max(f[i]!, m[i]!)])) as Nutrition;
  if (p.diet !== "nonveg") need.iron *= 1.8; // plant iron is absorbed less well (NIH guidance)
  return need;
}

/** These meals don't include a kid's school lunch, so they are asked to cover about 70% of a kid's day. */
export const shareOfDay = (role: Role) => (role === "kid" ? 0.7 : 1);

export function nutritionOf(foods: Portion[]): Nutrition {
  const total = Object.fromEntries(NUTRIENTS.map((n) => [n, 0])) as Nutrition;
  for (const { food, grams } of foods) {
    const f = FOOD.get(food);
    if (f) for (const n of NUTRIENTS) total[n] += (f.per100[n] * grams) / 100;
  }
  return total;
}

export type PlannedMeal = { day: string; slot: Slot; foods: Portion[] };
export type PersonCoverage = { person: Eater; coverage: Nutrition };

/** Average share of each daily need that the plan covers, per person (1 = fully covered). */
export function coverage(family: Eater[], meals: PlannedMeal[]): PersonCoverage[] {
  const days = new Set(meals.map((m) => m.day)).size || 1;
  return family.map((person) => {
    const need = dailyNeeds(person), size = portionOf(person), share = shareOfDay(person.role);
    const eaten = nutritionOf(meals.filter((m) => eatsSlot(person.role, m.slot)).flatMap((m) => m.foods));
    return { person, coverage: Object.fromEntries(NUTRIENTS.map((n) => [n, (eaten[n] * size) / days / (need[n] * share)])) as Nutrition };
  });
}

const TYPICAL: Partial<Record<Food["group"], number>> = { grain: 50, dal: 40, protein: 80, dairy: 200, leafy: 80, veg: 100, fruit: 120, nuts: 15 };
/** Rich foods nobody should be told to eat more of, even though they score well on paper. */
const NOT_A_FIX = new Set(["cream", "cheese", "maida", "white_bread", "noodles", "coconut", "mutton"]);
const ENERGY_GROUPS = new Set<Food["group"]>(["grain", "dal", "nuts"]);
const TIPS: Partial<Record<Nutrient, string>> = {
  kcal: "The simplest fix is a bigger helping: one more roti, or extra rice and dal, for whoever is still hungry.",
  iron: "Squeeze lemon on dal and greens, and keep tea away from meals: both help the body take in iron.",
  b12: "Vegetarian food has very little B12 outside milk, curd and paneer. If this stays low, ask your doctor about a test or supplement.",
  calcium: "A glass of milk or a bowl of curd a day closes most of this gap.",
  protein: "Add a dal, paneer, tofu or curd side to the lightest meal of the day.",
};

export type Gap = { nutrient: Nutrient; people: { name: string; percent: number }[]; atHome: string[]; toBuy: string[]; tip?: string };
export const LOW = 0.75;

/** Nutrients that fall short for someone, with foods that fix it: from the kitchen first, then to buy. */
export function gaps(people: PersonCoverage[], home: Set<string>, allowed: Set<string>): Gap[] {
  return NUTRIENTS.flatMap((nutrient): Gap[] => {
    const low = people.filter((p) => p.coverage[nutrient] < LOW);
    if (!low.length) return [];
    const best = FOODS.filter((f) => allowed.has(f.key) && !NOT_A_FIX.has(f.key) && TYPICAL[f.group] && f.per100[nutrient] > 0 && (nutrient !== "kcal" || ENERGY_GROUPS.has(f.group)))
      .sort((a, b) => b.per100[nutrient] * TYPICAL[b.group]! - a.per100[nutrient] * TYPICAL[a.group]!).slice(0, 25);
    return [{
      nutrient, tip: TIPS[nutrient],
      people: low.map((p) => ({ name: p.person.name, percent: Math.round(p.coverage[nutrient] * 100) })),
      atHome: best.filter((f) => home.has(f.key)).slice(0, 3).map((f) => f.label),
      toBuy: best.filter((f) => !home.has(f.key)).slice(0, 3).map((f) => f.label),
    }];
  });
}
