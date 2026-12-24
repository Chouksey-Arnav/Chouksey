import { FOOD, matchFood } from "./foods";

export type ParsedItem = { name: string; quantity: string };

const UNIT = "kgs?|kilos?|g|gms?|grams?|lbs?|pounds?|oz|ounces?|l|litres?|liters?|ml|gallons?|cups?|packs?|packets?|pkts?|bags?|bunch(?:es)?|cans?|tins?|box(?:es)?|bottles?|jars?|dozen|pieces?|pcs?|heads?|loaf|loaves|cartons?|blocks?";
const LEADING = new RegExp(`^((?:\\d+(?:[.,/]\\d+)?|(?:half|a|an|one|two|three|four|five|six)\\b)(?:\\s*(?:${UNIT})\\b\\.?)?)\\s*(?:of\\s+)?(.+)$`, "i");
const TRAILING = new RegExp(`^(.+?)[\\s:x×(-]+(\\d+(?:[.,/]\\d+)?\\s*(?:(?:${UNIT})\\b\\.?)?)\\)?$`, "i");

/** Turns "2 kg potatoes, bhindi, paneer 200g" (commas or new lines) into tidy items, without duplicates. */
export function parseList(text: string): ParsedItem[] {
  const seen = new Map<string, ParsedItem>();
  for (const raw of text.split(/[\n,;•]+/)) {
    const line = raw.replace(/^\s*(?:[-*]\s*|\d+[.)]\s+)/, "").replace(/\s+/g, " ").trim();
    if (!line) continue;
    let name = line, quantity = "";
    const lead = LEADING.exec(line);
    const trail = lead ? null : TRAILING.exec(line);
    if (lead) [quantity, name] = [lead[1]!, lead[2]!];
    else if (trail) [name, quantity] = [trail[1]!, trail[2]!];
    name = name.trim().slice(0, 60);
    if (!/\p{L}/u.test(name)) continue;
    name = name[0]!.toUpperCase() + name.slice(1);
    seen.set(name.toLowerCase(), { name, quantity: quantity.trim().slice(0, 40) });
  }
  return [...seen.values()].slice(0, 120);
}

const PIECE_GRAMS: Record<string, number> = {
  egg: 50, banana: 120, onion: 110, potato: 150, sweet_potato: 150, tomato: 100, lemon: 45, carrot: 60, apple: 180, orange: 140,
  capsicum: 150, cucumber: 200, mango: 200, guava: 100, pear: 170, cauliflower: 600, cabbage: 900, broccoli: 350, eggplant: 300,
  lauki: 700, zucchini: 200, avocado: 150, coconut: 400, papaya: 500, beetroot: 100, radish: 100, pumpkin: 1500, tortilla: 50,
};
const UNIT_GRAMS: [RegExp, number][] = [
  [/^(kgs?|kilos?|l|litres?|liters?)$/, 1000], [/^(g|gms?|grams?|ml)$/, 1], [/^(lbs?|pounds?)$/, 454],
  [/^(oz|ounces?)$/, 28], [/^gallons?$/, 3785],
];
const WORDS: Record<string, number> = { half: 0.5, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

/** Rough grams for a quantity such as "2 kg" or "6", or undefined when we can't tell ("1 bag"). */
export function toGrams(quantity: string, foodKey: string | null): number | undefined {
  const m = /^\s*(\d+(?:[.,]\d+)?(?:\/\d+)?|[a-z]+)\s*([a-z]*)/i.exec(quantity);
  if (!m) return undefined;
  const [num, den] = m[1]!.replace(",", ".").split("/");
  const n = WORDS[m[1]!.toLowerCase()] ?? Number(num) / (den ? Number(den) : 1);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const unit = m[2]!.toLowerCase();
  const weight = UNIT_GRAMS.find(([re]) => re.test(unit));
  if (weight) return n * weight[1];
  const piece = foodKey ? PIECE_GRAMS[foodKey] : undefined;
  if (!piece) return undefined;
  if (unit === "dozen") return n * 12 * piece;
  return unit === "" || /^(pieces?|pcs?|heads?)$/.test(unit) ? n * piece : undefined;
}

export type PantryItem = { id: string; name: string; quantity: string; food_key: string | null; use_soon: boolean };

export const pantryKeys = (items: Pick<PantryItem, "food_key">[]) => new Set(items.flatMap((i) => (i.food_key ? [i.food_key] : [])));

/** Foods we assume are always in the house, from the family's own staples list. */
export function stapleKeys(staples: string): Set<string> {
  return new Set(staples.split(/[,\n]/).flatMap((s) => matchFood(s)?.key ?? []));
}

export type Need = { key: string; label: string; grams: number; have?: number; meals: string[]; swap?: string };

/** Foods a cook could genuinely use in place of one another in the same dish. */
export const SWAPS = [
  ["paneer", "tofu"], ["spinach", "methi", "kale", "mustard_greens", "amaranth"], ["toor_dal", "moong_dal", "masoor_dal"],
  ["rajma", "chole", "kala_chana", "lobia", "black_beans"], ["cauliflower", "broccoli"], ["lauki", "turai", "zucchini"], ["poha", "puffed_rice"],
  ["potato", "sweet_potato"], ["guava", "orange", "berries", "papaya"], ["apple", "pear", "banana", "mango", "grapes"], ["almonds", "cashews", "walnuts", "peanuts"],
  ["rice", "brown_rice", "quinoa"], ["suji", "dalia", "vermicelli"], ["bread", "white_bread"], ["jaggery", "sugar", "honey"], ["coriander", "mint"], ["pumpkin_seeds", "sesame", "flax", "chia"],
];

/** What the upcoming meals need that the kitchen doesn't have, or doesn't have enough of. */
export function shoppingNeeds(
  meals: { title: string; foods: { food: string; grams: number }[]; extras: string[]; portions: number }[],
  pantry: PantryItem[],
  staples: string,
  allergens: Set<string> = new Set(),
): { foods: Need[]; extras: { name: string; meals: string[] }[] } {
  const home = pantryKeys(pantry), always = stapleKeys(staples);
  const total = new Map<string, Need>();
  const extras = new Map<string, { name: string; meals: string[] }>();
  const stapleWords = staples.toLowerCase();
  for (const meal of meals) {
    for (const { food, grams } of meal.foods) {
      const f = FOOD.get(food);
      if (!f || always.has(food)) continue;
      const need = total.get(food) ?? { key: food, label: f.label, grams: 0, meals: [] };
      need.grams += grams * meal.portions;
      if (!need.meals.includes(meal.title)) need.meals.push(meal.title);
      total.set(food, need);
    }
    for (const name of meal.extras) {
      const low = name.toLowerCase();
      if (stapleWords.includes(low) || pantry.some((p) => p.name.toLowerCase().includes(low))) continue;
      const entry = extras.get(low) ?? { name, meals: [] };
      if (!entry.meals.includes(meal.title)) entry.meals.push(meal.title);
      extras.set(low, entry);
    }
  }
  const foods: Need[] = [];
  for (const need of total.values()) {
    if (home.has(need.key)) {
      const grams = pantry.filter((p) => p.food_key === need.key).map((p) => toGrams(p.quantity, need.key));
      if (grams.some((g) => g === undefined)) continue; // amount unknown: assume there's enough
      const have = grams.reduce<number>((a, g) => a + g!, 0);
      if (have >= need.grams * 0.8) continue;
      need.have = have;
    } else {
      const swap = SWAPS.find((set) => set.includes(need.key))?.find((k) => home.has(k) && !FOOD.get(k)!.allergens.some((a) => allergens.has(a)));
      need.swap = swap && FOOD.get(swap)!.label;
    }
    foods.push(need);
  }
  return { foods: foods.sort((a, b) => b.meals.length - a.meals.length || b.grams - a.grams), extras: [...extras.values()] };
}

export const prettyGrams = (g: number) =>
  g >= 950 ? `${(Math.ceil(g / 100) / 10).toString()} kg` : `${Math.max(10, Math.ceil(g / 10) * 10)} g`;
