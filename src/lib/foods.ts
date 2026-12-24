import data from "./foods.data.json";

export const NUTRIENTS = ["kcal", "protein", "fibre", "iron", "calcium", "vitC", "vitA", "folate", "b12", "zinc"] as const;
export type Nutrient = (typeof NUTRIENTS)[number];
export type Nutrition = Record<Nutrient, number>;

export const ALLERGENS = ["dairy", "gluten", "nuts", "peanut", "soy", "egg", "sesame", "fish", "shellfish"] as const;

export type FoodGroup = "grain" | "dal" | "protein" | "dairy" | "fat" | "leafy" | "veg" | "fruit" | "nuts" | "sweet" | "other";
export type Food = {
  key: string; label: string; group: FoodGroup; allergens: string[]; nonveg: boolean; egg: boolean;
  aliases: string[]; per100: Nutrition; approx: boolean; source: string;
};
export const FOODS = data as unknown as Food[];
export const FOOD = new Map(FOODS.map((f) => [f.key, f]));

const squash = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
const ALIASES: [string, Food][] = FOODS
  .flatMap((f) => [...f.aliases, f.label.replace(/\(.*\)/, "")].map((a): [string, Food] => [squash(a), f]))
  .sort((a, b) => b[0].length - a[0].length);
const singular = (s: string) => s.replace(/(oes)\b/g, "o").replace(/([^s])s\b/g, "$1");

/** Processed products whose name contains a plain food but which are not that food. */
const NOT_THE_FOOD = /\b(chips|cookies?|biscuits?|cake|juice|soda|sauce|ketchup|pickle|achaar|masala|powder|ice cream|jam|soup|candy|chocolate|paste|vinegar)\b/;

/** Finds the food a pantry line refers to. The longest matching name wins ("sweet potato" over "potato"). */
export function matchFood(name: string): Food | undefined {
  const text = squash(name);
  if (!text) return undefined;
  const exact = ALIASES.find(([a]) => a === text || singular(a) === singular(text));
  if (exact) return exact[1];
  if (NOT_THE_FOOD.test(text)) return undefined;
  const padded = ` ${singular(text)} `;
  return ALIASES.find(([a]) => padded.includes(` ${singular(a)} `))?.[1];
}

const NONVEG = /\b(chicken|murgh|mutton|lamb|goat|keema|kheema|beef|pork|bacon|ham|sausages?|pepperoni|salami|turkey|duck|fish|machh?li|salmon|tuna|cod|tilapia|shrimps?|prawns?|jhinga|crab|lobster|meat|non[- ]?veg)\b/i;
const MOCK = /\b(veg|veggie|vegan|vegetarian|soya|soy|mock|plant[- ]based|jackfruit|beyond|impossible)\s+(\w+\s+)?(keema|kheema|chicken|sausages?|bacon|meat|fish|ham)\b/gi;
export const looksNonVeg = (text: string) => NONVEG.test(text.replace(MOCK, ""));
export const looksEgg = (text: string) => /\b(eggs?|anda|omelett?e|bhurji)\b/i.test(text.replace(/\b(egg[- ]?less|paneer bhurji|tofu bhurji)\b/gi, ""));

export const ALLERGEN_WORDS: Record<string, RegExp> = {
  dairy: /\b(milk|curd|dahi|yogh?urt|cheese|cheesy|paneer|butter|makhani|ghee|cream|malai|kheer|lassi|raita|pizza|mac and cheese)\b/i,
  gluten: /\b(atta|wheat|roti|chapati|paratha|puri|naan|bread|toast|pasta|noodles?|maggi|pizza|burger|sandwich|suji|upma|samosa|pav|cake|macaroni)\b/i,
  nuts: /\b(almonds?|badam|cashews?|kaju|walnuts?|akhrot|pista|pistachios?|nuts?)\b/i,
  peanut: /\b(peanuts?|moongphali|groundnuts?)\b/i,
  soy: /\b(soya?|tofu)\b/i,
  egg: /\b(eggs?|anda|omelett?e)\b/i,
  sesame: /\b(sesame|til|tahini|hummus)\b/i,
  fish: /\b(fish|salmon|tuna|tilapia|cod|machh?li)\b/i,
  shellfish: /\b(shrimps?|prawns?|jhinga|crab|lobster)\b/i,
};
/** Allergens a free-text dish name seems to contain, limited to the ones we were asked about. */
export function allergensIn(text: string, among: Iterable<string>): string[] {
  const plain = text.replace(/\b(coconut|almond|cashew|soy|oat) (milk|cream|curd|yogh?urt)\b/gi, "$1").replace(/\bpeanut butter\b/gi, "peanut").replace(/\bbutter(nut| beans?)\b/gi, "");
  return [...among].filter((a) => ALLERGEN_WORDS[a]?.test(plain));
}
