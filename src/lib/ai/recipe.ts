import "server-only";
import { z } from "zod";
import { FOOD, allergensIn, looksEgg, looksNonVeg } from "../foods";
import type { Portion } from "../nutrition";
import { runAi, type Check } from "./providers";

export type Recipe = { steps: string[]; ahead: string; tip: string };
const shape = z.object({ steps: z.array(z.string().trim().min(3)).min(2).max(14), ahead: z.string(), tip: z.string() });

/** Every line the family will read is checked, not just the steps: "do ahead" and the tip are cooking directions too. */
export function checkRecipe(raw: unknown, foods: Portion[], avoid: Set<string>): Check<Recipe> {
  const r = shape.safeParse(raw);
  if (!r.success) return { problems: ["Give 4 to 9 steps, plus ahead and tip."] };
  const text = [...r.data.steps, r.data.ahead, r.data.tip].join(" . "), problems: string[] = [];
  const has = (kind: "nonveg" | "egg") => foods.some((f) => FOOD.get(f.food)?.[kind]);
  if (!has("nonveg") && looksNonVeg(text)) problems.push("This dish is vegetarian: don't mention meat or fish.");
  // On its own "bhurji" is just a scramble, and paneer bhurji steps say it often.
  if (!has("egg") && looksEgg(text.replace(/\bbhurji\b/gi, ""))) problems.push("This dish has no egg: don't mention egg.");
  // Words like "dairy-free butter" are rare here; being strict is the safe side for allergies.
  const bad = allergensIn(text, avoid);
  if (bad.length) problems.push(`Remove every mention of ${bad.join(", ")}: someone is allergic.`);
  return problems.length ? { problems } : { value: r.data };
}

export async function writeRecipe(
  meal: { title: string; minutes: number; foods: Portion[]; extras: string[]; veg_swap: string }, portions: number, staples: string, avoid: Set<string>,
): Promise<Recipe> {
  const { value } = await runAi<Recipe>({
    task: "write_recipe", maxTokens: 2500,
    system: `You write short, clear recipes for an Indian home cook. Simple words, one action per step, with times and heat levels.
Use only the listed ingredients plus everyday salt, spices and water. Don't add other main ingredients.`,
    prompt: [
      `Dish: ${meal.title}. About ${meal.minutes} minutes.`,
      `Ingredients for the whole family:\n${meal.foods.map((f) => `- ${FOOD.get(f.food)?.label ?? f.food}: ${Math.round((f.grams * portions) / 5) * 5} g raw`).join("\n")}`,
      meal.extras.length && `Also: ${meal.extras.join(", ")}`,
      `Always in the house: ${staples}`,
      meal.veg_swap && `Vegetarian version to mention in the tip: ${meal.veg_swap}`,
      avoid.size && `Someone is allergic to: ${[...avoid].join(", ")}. Never use these.`,
      `Give 4 to 9 steps, anything to do ahead such as soaking (or empty), and one useful tip.`,
    ].filter(Boolean).join("\n\n"),
    schema: {
      type: "object", additionalProperties: false, required: ["steps", "ahead", "tip"],
      properties: { steps: { type: "array", items: { type: "string" } }, ahead: { type: "string" }, tip: { type: "string" } },
    },
    check: (raw) => checkRecipe(raw, meal.foods, avoid),
  });
  return value;
}
