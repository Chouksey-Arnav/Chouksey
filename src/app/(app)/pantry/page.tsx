import { X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { addItems, clearPantry, editItem } from "@/actions/pantry";
import { ActionForm, Submit } from "@/components/form";
import { Scanner } from "@/components/scanner";
import { requireMember } from "@/lib/auth";
import { FOOD, type FoodGroup } from "@/lib/foods";
import { getPantry } from "@/lib/queries";

export const metadata: Metadata = { title: "Kitchen" };
const SECTIONS: { name: string; groups: FoodGroup[] }[] = [
  { name: "Vegetables", groups: ["veg", "leafy"] }, { name: "Fruit", groups: ["fruit"] }, { name: "Milk, paneer and protein", groups: ["dairy", "protein"] },
  { name: "Dal and beans", groups: ["dal"] }, { name: "Grains and flour", groups: ["grain"] }, { name: "Nuts, oil and the rest", groups: ["nuts", "fat", "sweet", "other"] },
];

export default async function Pantry() {
  const me = await requireMember("cook", "adult");
  const pantry = await getPantry();
  const group = (key: string | null) => (key ? FOOD.get(key)?.group : undefined);
  const sections = [
    ...SECTIONS.map((s) => ({ name: s.name, items: pantry.filter((p) => { const g = group(p.food_key); return g && s.groups.includes(g); }) })),
    { name: "Other things", items: pantry.filter((p) => !group(p.food_key)) },
  ].filter((s) => s.items.length);
  return (
    <>
      <h1 className="title">What&rsquo;s in the kitchen</h1>
      <p className="mt-4 max-w-xl text-soft">Meals are planned around this list, so keep it roughly right. Amounts are optional.</p>
      <div className="mt-8 grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
        <Scanner />
        <div>
          <h2 className="heading">Or type a list</h2>
          <ActionForm action={addItems} resetOnOk className="mt-3 grid gap-3">
            <label className="grid gap-2"><span className="text-[15px] leading-6 text-soft">Put commas or new lines between things. You can paste a whole list.</span>
              <textarea name="list" rows={5} required className="field" placeholder={"2 kg potatoes, bhindi, paneer 200 g,\n6 bananas, toor dal, milk"} /></label>
            <div><Submit busy="Adding…">Add to the kitchen</Submit></div>
          </ActionForm>
        </div>
      </div>
      <section className="mt-16">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="heading">{pantry.length ? `${pantry.length} ${pantry.length === 1 ? "thing" : "things"} at home` : "Nothing here yet"}</h2>
          {pantry.length > 0 && <div className="flex flex-wrap gap-2">
            {me.role === "cook" && <Link href="/plan" className="btn btn-main">Plan meals with this</Link>}
            <ActionForm action={clearPantry} confirm="Remove everything from the kitchen list?"><Submit className="btn btn-plain">Clear the list</Submit></ActionForm></div>}
        </div>
        {!pantry.length && <p className="mt-2 text-soft">Add food with a photo or a list above.</p>}
        <div className="mt-6 grid gap-x-12 gap-y-10 md:grid-cols-2">
          {sections.map((s) => (
            <div key={s.name}>
              <h3 className="text-[15px] text-soft">{s.name}</h3>
              <ul className="mt-2 divide-y border-y">
                {s.items.map((p) => (
                  <li key={p.id}>
                    <ActionForm action={editItem} className="flex flex-wrap items-center gap-1 py-1.5" showOk={false}>
                      <input type="hidden" name="id" value={p.id} />
                      <span className="min-w-0 flex-1 truncate">{p.name}</span>
                      <input key={p.quantity} name="quantity" defaultValue={p.quantity} maxLength={40} placeholder="Amount" aria-label={`Amount of ${p.name}`} title="Press Enter to save"
                        className="w-20 rounded-md bg-transparent px-2 py-1 text-right text-[16px] text-soft placeholder:text-soft/60 hover:bg-tint-2" />
                      <button type="submit" name="intent" value="quantity" hidden aria-hidden tabIndex={-1} />
                      <Submit name="intent" value="soon" aria-label={p.use_soon ? `${p.name} is marked to use soon. Remove the mark` : `Mark ${p.name} to use soon`} className={`chip min-h-9 px-3 ${p.use_soon ? "chip-warn" : "!bg-transparent text-soft hover:!bg-tint-2"}`}>Use soon</Submit>
                      <Submit name="intent" value="remove" aria-label={`Remove ${p.name}`} className="grid size-10 place-items-center rounded-full text-soft hover:bg-tint-2"><X className="size-4" aria-hidden /></Submit>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
