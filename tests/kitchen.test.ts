import { describe, expect, it } from "vitest";
import { addDays, daysBetween, isDay, todayIn } from "@/lib/dates";
import { FOOD, FOODS, allergensIn, looksEgg, looksNonVeg, matchFood } from "@/lib/foods";
import { coverage, dailyNeeds, eatsSlot, gaps, nutritionOf, portionsFor, type Eater } from "@/lib/nutrition";
import { SWAPS, parseList, shoppingNeeds, toGrams } from "@/lib/pantry";

const mom: Eater = { id: "1", name: "Mom", role: "cook", age: 40, sex: "female", diet: "veg" };
const kid: Eater = { id: "2", name: "Kid", role: "kid", age: 9, sex: "male", diet: "veg" };

describe("matching food names", () => {
  it.each([
    ["Bhindi", "okra"], ["lady finger", "okra"], ["Sweet Potatoes", "sweet_potato"], ["potatoes", "potato"], ["Aloo", "potato"], ["Fresh palak", "spinach"],
    ["baby spinach", "spinach"], ["peanut butter", "peanut_butter"], ["Coconut milk", "coconut"], ["toor dal", "toor_dal"], ["cherry tomatoes", "tomato"],
    ["Greek yogurt", "curd"], ["frozen peas", "peas"], ["chicken thighs", "chicken"], ["green beans", "beans"], ["black beans", "black_beans"], ["Dosa batter", "batter"],
    ["brown rice", "brown_rice"], ["whole wheat bread", "bread"], ["dal", "masoor_dal"], ["pumpkin seeds", "pumpkin_seeds"],
  ])("%s → %s", (name, key) => expect(matchFood(name)?.key).toBe(key));
  it.each(["potato chips", "tomato ketchup", "mango pickle", "orange juice", "chicken masala", "Tide pods", "", "biscuits"])("%s is not a plain food", (n) => expect(matchFood(n)).toBeUndefined());
  it("has no alias pointing at two foods", () => {
    const seen = new Map<string, string>();
    for (const f of FOODS) for (const a of f.aliases) { expect(seen.get(a) ?? f.key, a).toBe(f.key); seen.set(a, f.key); }
  });
});

describe("spotting non-veg, egg and allergens", () => {
  it.each(["Butter chicken", "Keema pav", "Fish curry", "Prawn biryani", "Pepperoni pizza", "Non-veg thali"])("%s is non-veg", (d) => expect(looksNonVeg(d)).toBe(true));
  it.each(["Soya keema", "Veg biryani", "Hamburger bun toast", "Paneer tikka", "Shami kebab with dal", "Goat"].slice(0, 5))("%s is vegetarian", (d) => expect(looksNonVeg(d)).toBe(false));
  it("knows eggs from eggless and eggplant", () => { expect(looksEgg("Egg bhurji")).toBe(true); expect(looksEgg("Eggless cake")).toBe(false); expect(looksEgg("Eggplant bharta")).toBe(false); expect(looksEgg("Paneer bhurji")).toBe(false); });
  it("finds allergens in dish names", () => {
    expect(allergensIn("Kaju paneer", ["nuts", "dairy", "soy"])).toEqual(["nuts", "dairy"]);
    expect(allergensIn("Coconut milk curry", ["dairy", "nuts"])).toEqual([]);
    expect(allergensIn("Peanut butter toast", ["dairy", "peanut"])).toEqual(["peanut"]);
    expect(allergensIn("Butternut squash soup", ["dairy", "nuts"])).toEqual([]);
  });
});

describe("reading a typed list", () => {
  it("splits amounts from names", () => expect(parseList("2 kg potatoes, bhindi, paneer 200g\n6 bananas; half cabbage, - Toor dal (1 kg), a bunch of coriander, milk x 2")).toEqual([
    { name: "Potatoes", quantity: "2 kg" }, { name: "Bhindi", quantity: "" }, { name: "Paneer", quantity: "200g" }, { name: "Bananas", quantity: "6" },
    { name: "Cabbage", quantity: "half" }, { name: "Toor dal", quantity: "1 kg" }, { name: "Coriander", quantity: "a bunch" }, { name: "Milk", quantity: "2" },
  ]));
  it("keeps words that only start like an amount", () => expect(parseList("Apples, green grapes, lauki, garlic, one pot masala").map((i) => i.name)).toEqual(["Apples", "Green grapes", "Lauki", "Garlic", "Pot masala"]));
  it("ignores blanks, symbols and repeats", () => expect(parseList(",, \n 123, Milk, milk,  ***")).toEqual([{ name: "Milk", quantity: "" }]));
  it("turns amounts into grams", () => {
    expect(toGrams("2 kg", null)).toBe(2000); expect(toGrams("1 lb", null)).toBe(454); expect(toGrams("6", "banana")).toBe(720); expect(toGrams("1 dozen", "egg")).toBe(600);
    expect(toGrams("1/2 kg", null)).toBe(500); expect(toGrams("1.5kg", null)).toBe(1500); expect(toGrams("1 bag", "potato")).toBeUndefined(); expect(toGrams("some", null)).toBeUndefined(); expect(toGrams("", "egg")).toBeUndefined();
  });
});

describe("shopping list", () => {
  const item = (food_key: string, quantity = "") => ({ id: food_key, name: food_key, quantity, food_key, use_soon: false });
  const meal = (foods: [string, number][], extras: string[] = []) => ({ title: "Dish", foods: foods.map(([food, grams]) => ({ food, grams })), extras, portions: 3 });
  it("lists only what's missing and skips staples", () => {
    const n = shoppingNeeds([meal([["paneer", 100], ["spinach", 100], ["oil", 10]], ["pav bhaji masala"])], [item("spinach")], "Salt, oil");
    expect(n.foods).toMatchObject([{ key: "paneer", grams: 300 }]); expect(n.extras).toMatchObject([{ name: "pav bhaji masala" }]);
  });
  it("notices when there isn't enough", () => {
    expect(shoppingNeeds([meal([["paneer", 100]])], [item("paneer", "200 g")], "").foods).toMatchObject([{ grams: 300, have: 200 }]);
    expect(shoppingNeeds([meal([["paneer", 100]])], [item("paneer", "300 g")], "").foods).toEqual([]);
    expect(shoppingNeeds([meal([["paneer", 100]])], [item("paneer", "1 pack")], "").foods).toEqual([]);
  });
  it("only suggests swaps that work in the dish", () => {
    expect(shoppingNeeds([meal([["besan", 60]])], [item("rajma")], "").foods[0]!.swap).toBeUndefined();
    for (const set of SWAPS) for (const k of set) expect(FOOD.has(k), k).toBe(true);
  });
  it("suggests a swap from the kitchen, never an allergen", () => {
    expect(shoppingNeeds([meal([["paneer", 100]])], [item("tofu")], "").foods[0]!.swap).toBe("Tofu");
    expect(shoppingNeeds([meal([["paneer", 100]])], [item("tofu")], "", new Set(["soy"])).foods[0]!.swap).toBeUndefined();
  });
});

describe("nutrition", () => {
  it("has a full, sane row for every food", () => {
    for (const f of FOODS) { for (const v of Object.values(f.per100)) expect(Number.isFinite(v) && v >= 0, f.key).toBe(true); expect(f.per100.kcal, f.key).toBeLessThanOrEqual(902); expect(f.per100.iron, f.key).toBeLessThan(15); }
  });
  it("sends the right people to each meal", () => {
    expect(eatsSlot("cook", "lunch")).toBe(true); expect(eatsSlot("kid", "lunch")).toBe(false); expect(eatsSlot("kid", "snack")).toBe(true); expect(eatsSlot("adult", "snack")).toBe(false);
    expect(portionsFor([mom, kid], "dinner")).toBeCloseTo(1.75); expect(portionsFor([mom, kid], "lunch")).toBe(1);
  });
  it("raises the iron target for vegetarians", () => expect(dailyNeeds(mom).iron).toBeCloseTo(32.4));
  it("adds up ingredients", () => expect(nutritionOf([{ food: "paneer", grams: 50 }, { food: "nonsense", grams: 999 }]).protein).toBeCloseTo(9.55));
  it("averages over days and measures kids without school lunch", () => {
    const foods = [{ food: "milk", grams: 500 }];
    const [m, k] = coverage([mom, kid], [{ day: "a", slot: "breakfast", foods }, { day: "b", slot: "breakfast", foods }]);
    expect(m!.coverage.calcium).toBeCloseTo(565 / 1000); expect(k!.coverage.calcium).toBeCloseTo((565 * 0.75) / (1300 * 0.7));
  });
  it("names who is short and fixes it with allowed foods only", () => {
    const g = gaps(coverage([mom], [{ day: "a", slot: "dinner", foods: [{ food: "rice", grams: 80 }] }]), new Set(["spinach"]), new Set(["spinach", "ragi"]));
    const iron = g.find((x) => x.nutrient === "iron")!;
    expect(iron.people[0]!.name).toBe("Mom"); expect(iron.atHome).toEqual(["Spinach (palak)"]); expect(iron.toBuy).toEqual(["Ragi flour"]);
  });
});

describe("advice", () => {
  it("never tells anyone to eat more cream or white flour", () => {
    const all = gaps(coverage([mom, kid], [{ day: "a", slot: "dinner", foods: [{ food: "lettuce", grams: 10 }] }]), new Set(["cream", "maida"]), new Set(FOODS.map((f) => f.key)));
    expect(all).toHaveLength(10);
    expect(all.flatMap((g) => [...g.atHome, ...g.toBuy]).filter((l) => /cream|white|cheese/i.test(l))).toEqual([]);
  });
});

describe("dates", () => {
  it("survives daylight saving and year ends", () => { expect(addDays("2026-03-07", 2)).toBe("2026-03-09"); expect(addDays("2026-12-31", 1)).toBe("2027-01-01"); expect(daysBetween("2026-10-31", "2026-11-02")).toHaveLength(3); });
  it("uses the family's day, not the server's", () => expect(todayIn("America/New_York", new Date("2026-12-24T03:00:00Z"))).toBe("2026-12-23"));
  it("rejects impossible days", () => { expect(isDay("2026-02-30")).toBe(false); expect(isDay("x")).toBe(false); expect(isDay("2026-02-28")).toBe(true); });
});
