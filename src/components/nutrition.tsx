import { NUTRIENTS } from "@/lib/foods";
import { LABEL, LOW, type Gap, type PersonCoverage } from "@/lib/nutrition";

const list = (items: string[]) => new Intl.ListFormat("en", { type: "disjunction" }).format(items);

export function NutritionPanel({ people, gaps, days }: { people: PersonCoverage[]; gaps: Gap[]; days: number }) {
  const groups = [
    { name: "Parents", list: people.filter((p) => p.person.role !== "kid") },
    { name: "Kids", list: people.filter((p) => p.person.role === "kid") },
  ].filter((g) => g.list.length);
  return (
    <section className="mt-20 grid gap-10 lg:grid-cols-[5fr_7fr] lg:gap-16" aria-labelledby="nutrition">
      <div>
        <h2 id="nutrition" className="heading">Is it healthy enough?</h2>
        <p className="mt-3 text-soft">How much of each day&rsquo;s needs this plan covers, averaged over {days === 1 ? "the day" : `${days} days`}.
          {groups.some((g) => g.name === "Kids") && " Kids are measured without their school lunch, which should add the rest."}</p>
        <div className="mt-6 grid gap-8">
          {groups.map((g) => (
            <div key={g.name}>
              <h3 className="text-[15px]">{g.name}</h3>
              <ul className="mt-2 grid gap-1.5">
                {NUTRIENTS.map((n) => {
                  const value = g.list.reduce((s, p) => s + p.coverage[n], 0) / g.list.length;
                  return (
                    <li key={n} className="grid grid-cols-[96px_1fr_48px] items-center gap-3 text-[14px] leading-6">
                      <span>{LABEL[n].name.replace("Vitamin", "Vit.")}</span>
                      <span className="h-1.5 rounded-full bg-tint-2" aria-hidden><span className="block h-full rounded-full" style={{ width: `${Math.min(100, value * 100)}%`, background: value < LOW ? "var(--color-warn)" : "var(--color-good)" }} /></span>
                      <span className="text-right tabular-nums text-soft">{Math.round(value * 100)}%</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-6 text-[14px] leading-6 text-soft">These are estimates from raw ingredients, using USDA food data and US daily targets. They guide planning and aren&rsquo;t medical advice. Vitamin D isn&rsquo;t shown because food gives very little of it.</p>
      </div>
      <div>
        <h2 className="heading">{gaps.length ? "What’s low, and how to fix it" : "Nothing important is low"}</h2>
        {gaps.length ? (
          <div className="mt-4 border-t">
            {gaps.map((g, i) => (
              <details key={g.nutrient} open={i === 0} className="group border-b">
                <summary className="flex items-center justify-between gap-4 py-4">
                  <span>{LABEL[g.nutrient].name}<span className="block text-[14px] leading-6 text-soft">Low for {g.people.map((p) => `${p.name} (${p.percent}%)`).join(", ")}</span></span>
                  <span className="text-2xl font-light transition-transform group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <div className="grid gap-2 pb-5 text-[15px] leading-6 text-soft">
                  {g.atHome.length > 0 && <p><span className="text-ink">You have:</span> use more {list(g.atHome)}.</p>}
                  {g.toBuy.length > 0 && <p><span className="text-ink">Worth buying:</span> {list(g.toBuy)}.</p>}
                  {g.tip && <p>{g.tip}</p>}
                </div>
              </details>
            ))}
          </div>
        ) : <p className="mt-3 text-soft">Every nutrient we track reaches at least {LOW * 100}% for everyone.</p>}
      </div>
    </section>
  );
}
