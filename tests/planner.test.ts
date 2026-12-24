import { describe, expect, it } from "vitest";
import { checkRecipe } from "@/lib/ai/recipe";
import { allowedFoods, checkMeals, plannable, planSchema, sizeUp, type PlanInput } from "@/lib/ai/planner";

const person = { id: "1", name: "Mom", role: "cook" as const, age: 40, sex: null, diet: "veg" as const, allergies: [] as string[], dislikes: "" };
const pantry = (...keys: string[]) => keys.map((k) => ({ name: k, quantity: "", food_key: k, use_soon: false }));
const input = (over: Partial<PlanInput>): PlanInput => ({ family: [person], pantry: [], settings: { breakfast_favourites: "", priorities: "", routine: "", staples: "" }, allowNonVeg: false, note: "", requests: [], ...over });
const keys = (i: PlanInput) => allowedFoods(i).map((f) => f.key);

describe("what the AI may choose from", () => {
  it("has no meat or egg unless it's in the kitchen", () => { const k = keys(input({ allowNonVeg: true })); expect(k).not.toContain("chicken"); expect(k).not.toContain("egg"); });
  it("allows only the meat that's there, and only when switched on", () => {
    expect(keys(input({ pantry: pantry("chicken"), allowNonVeg: true }))).toContain("chicken");
    expect(keys(input({ pantry: pantry("chicken"), allowNonVeg: true }))).not.toContain("fish");
    expect(keys(input({ pantry: pantry("chicken") }))).not.toContain("chicken");
  });
  it("removes allergens even when they're at home", () => {
    const k = keys(input({ family: [{ ...person, allergies: ["dairy", "peanut"] }], pantry: pantry("paneer", "peanuts") }));
    for (const x of ["paneer", "milk", "curd", "ghee", "butter", "cheese", "cream", "peanuts", "peanut_butter"]) expect(k).not.toContain(x);
    expect(k).toContain("tofu");
  });
  it("builds a schema Groq's strict mode accepts", () => {
    const walk = (s: any): void => {
      if (s?.type === "object") { expect(s.additionalProperties).toBe(false); expect([...s.required].sort()).toEqual(Object.keys(s.properties).sort()); Object.values(s.properties).forEach(walk); }
      if (s?.type === "array") walk(s.items);
    };
    walk(planSchema(["2026-01-01"], allowedFoods(input({})), ["R1"]));
  });
  it("holds back requests that can't be cooked", () => {
    const foods = allowedFoods(input({})), ask = (dish: string) => ({ id: "x", dish, note: "" });
    expect(plannable(ask("Chicken biryani"), foods, new Set())).toBe(false); expect(plannable(ask("Pizza"), foods, new Set(["dairy"]))).toBe(false); expect(plannable(ask("Pav bhaji"), foods, new Set())).toBe(true);
  });
});

describe("checking a recipe", () => {
  const foods = [{ food: "paneer", grams: 80 }, { food: "atta", grams: 80 }], good = { steps: ["Crumble the paneer.", "Stir the bhurji for 5 minutes."], ahead: "", tip: "" };
  const problems = (over: object, avoid: string[] = [], f = foods) => { const r = checkRecipe({ ...good, ...over }, f, new Set(avoid)); return "problems" in r ? r.problems.join(" ") : ""; };
  it("accepts paneer bhurji as egg-free", () => expect(problems({})).toBe(""));
  it.each(["steps", "ahead", "tip"])("finds allergens, egg and meat in %s", (field) => {
    const say = (s: string) => ({ [field]: field === "steps" ? ["Heat the pan.", s] : s });
    expect(problems(say("Top with crushed peanuts."), ["peanut"])).toContain("peanut");
    expect(problems(say("Beat an egg and fold it in."))).toContain("no egg");
    expect(problems(say("Serve with chicken."))).toContain("vegetarian");
  });
  it("allows egg and meat the meal really has", () => expect(problems({ tip: "Serve the egg with the chicken." }, [], [{ food: "egg", grams: 100 }, { food: "chicken", grams: 100 }])).toBe(""));
});

describe("checking the AI's answer", () => {
  const day = "2026-01-01";
  const meal = (slot: string, title: string, over = {}) => ({ day, slot, title, why: "Good.", minutes: 20, foods: [{ food: "atta", grams: 80 }, { food: "spinach", grams: 100 }], extras: [], request: "none", veg_swap: "", ...over });
  const four = (over: Record<string, object> = {}) => ({ meals: ["breakfast", "lunch", "snack", "dinner"].map((s) => meal(s, `Dish ${s}`, over[s])) });
  const ctx = (over = {}) => ({ days: [day], foods: allowedFoods(input({})), avoid: new Set<string>(), usedTitles: [] as string[], refs: new Map([["R1", "id-1"]]), ...over });
  const problems = (raw: unknown, over = {}) => { const r = checkMeals(raw, ctx(over)); return "problems" in r ? r.problems.join(" ") : ""; };

  it("accepts a good day", () => expect(checkMeals(four(), ctx())).toHaveProperty("value.length", 4));
  it("catches a missing meal", () => expect(problems({ meals: four().meals.slice(1) })).toContain("Missing breakfast"));
  it("catches foods that aren't allowed", () => expect(problems(four({ dinner: { foods: [{ food: "chicken", grams: 200 }, { food: "rice", grams: 80 }] } }))).toContain("not an allowed food"));
  it("understands another name for an allowed food, but never guesses at allergens or meat", () => {
    const named = (food: string, over = {}) => checkMeals(four({ dinner: { foods: [{ food, grams: 100 }, { food: "atta", grams: 80 }] } }), ctx(over));
    const r = named("palak");
    expect("value" in r && r.value.find((m) => m.slot === "dinner")!.foods.map((f) => f.food)).toContain("spinach");
    for (const [food, avoid] of [["peanut_oil", ["peanut"]], ["chicken_masala", []], ["egg", []], ["pea nuts", ["peanut"]], ["unicorn", []]] as [string, string[]][]) expect(named(food, { avoid: new Set(avoid) })).toHaveProperty("problems");
  });
  it("catches meat, egg and allergens hidden in words", () => {
    expect(problems(four({ dinner: { title: "Chicken curry" } }))).toContain("isn't allowed"); expect(problems(four({ dinner: { extras: ["fish sauce"] } }))).toContain("meat or fish");
    expect(problems(four({ snack: { title: "Egg toast" } }))).toContain("egg"); expect(problems(four({ snack: { title: "Peanut chaat" } }), { avoid: new Set(["peanut"]) })).toContain("peanut");
  });
  it("catches silly portions and repeats", () => {
    expect(problems(four({ dinner: { foods: [{ food: "spinach", grams: 20 }] } }))).toContain("kcal"); expect(problems(four({ dinner: { foods: [{ food: "atta", grams: 500 }] } }))).toContain("kcal");
    expect(problems(four({ dinner: { title: "Dish lunch" } }))).toContain("already used"); expect(problems(four({ dinner: { title: "Dish lunch" } }), { allowRepeats: true })).toBe(""); expect(problems(four(), { usedTitles: ["dish dinner"] })).toContain("already used");
  });
  it("keeps the good meals and only asks again for the bad one", () => {
    const kept = new Map();
    const p = checkMeals(four({ snack: { title: "Egg toast" } }), ctx({ kept }));
    expect("problems" in p && p.problems.filter((x) => x.startsWith("Missing"))).toEqual([`Missing snack on ${day}.`]); expect(kept.size).toBe(3);
    expect(checkMeals({ meals: [meal("snack", "Dish lunch")] }, ctx({ kept }))).toHaveProperty("problems");
    expect(checkMeals({ meals: [meal("snack", "Fruit bowl")] }, ctx({ kept }))).toHaveProperty("value.length", 4);
  });
  it("drops side notes that name an allergen but keeps the meal", () => {
    const foods = allowedFoods(input({ pantry: pantry("chicken"), allowNonVeg: true }));
    const r = checkMeals(four({ dinner: { title: "Chicken curry", foods: [{ food: "chicken", grams: 120 }, { food: "rice", grams: 80 }], why: "Tasty with peanuts.", veg_swap: "Use peanut tofu." } }), ctx({ foods, avoid: new Set(["peanut"]) }));
    expect("value" in r && r.value.find((m) => m.slot === "dinner")).toMatchObject({ title: "Chicken curry", why: "", veg_swap: "" });
  });
  it("tidies leaked request codes and doubled ingredients", () => {
    const r = checkMeals(four({ dinner: { title: "Pav bhaji (request R1)", request: "R1", extras: ["spinach", "Kasuri methi"] } }), ctx());
    expect("value" in r && r.value.find((m) => m.slot === "dinner")).toMatchObject({ title: "Pav bhaji", extras: ["Kasuri methi"], request_id: "id-1" });
  });
  it("sizes small plates up to a proper meal, within reason", () => {
    const small = [{ food: "rice", grams: 60 }, { food: "toor_dal", grams: 40 }, { food: "oil", grams: 8 }], big = sizeUp(small, "dinner");
    expect(big.every((f, i) => f.grams >= small[i]!.grams && f.grams <= small[i]!.grams * 1.7)).toBe(true); expect(big[0]!.grams).toBeGreaterThan(80);
    const enough = [{ food: "rice", grams: 200 }, { food: "oil", grams: 10 }]; expect(sizeUp(enough, "dinner")).toEqual(enough);
  });
  it("uses each request once and ignores made-up ones", () => {
    const r = checkMeals(four({ lunch: { request: "R1" }, dinner: { request: "R1" }, snack: { request: "R9" } }), ctx());
    expect("value" in r && r.value.filter((m) => m.request_id === "id-1")).toHaveLength(1);
  });
  it.each([null, {}, { meals: "x" }, { meals: [{}] }, []])("survives junk %j", (raw) => expect(checkMeals(raw, ctx())).toHaveProperty("problems"));
});
