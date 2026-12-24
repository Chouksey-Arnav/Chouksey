import type { Metadata } from "next";
import { placeRequest } from "@/actions/plan";
import { answerRequest, askForDish, withdrawRequest } from "@/actions/requests";
import { ActionForm, Submit } from "@/components/form";
import { SLOT_NAME } from "@/components/meal";
import { familyAllergens } from "@/lib/ai/planner";
import { requireMember } from "@/lib/auth";
import { formatDay } from "@/lib/dates";
import { allergensIn, looksEgg, looksNonVeg } from "@/lib/foods";
import { getFamily, getRequests, getUpcomingMeals, type Request } from "@/lib/queries";

export const metadata: Metadata = { title: "Requests" };

export default async function Requests() {
  const me = await requireMember();
  const [family, requests, meals] = await Promise.all([getFamily(), getRequests(), getUpcomingMeals()]);
  const cook = me.role === "cook", avoid = familyAllergens(family);
  const pending = requests.filter((r) => r.status === "pending"), answered = requests.filter((r) => r.status !== "pending");
  const warnings = (r: Request) => {
    const found = allergensIn(r.dish, avoid);
    return [
      ...found.map((a) => `May contain ${a}. ${family.filter((f) => f.allergies.includes(a)).map((f) => f.name).join(", ")} can't have it.`),
      ...(looksNonVeg(r.dish) ? ["This is non-veg."] : looksEgg(r.dish) ? ["This has egg."] : []),
    ];
  };
  return (
    <div className="grid gap-14 lg:grid-cols-[5fr_7fr] lg:gap-20">
      <div>
        <h1 className="title">Ask for a dish</h1>
        <p className="mt-4 text-soft">{cook ? "Anyone in the family can ask. You decide what gets cooked." : "Tell the cook what you’re craving. You’ll see a yes or no here."}</p>
        <ActionForm action={askForDish} resetOnOk className="mt-6 grid gap-4">
          {me.role !== "kid" && family.length > 1 && <label className="grid gap-2">Who is it for?
            <select name="for" className="field" defaultValue={me.id}>{family.map((f) => <option key={f.id} value={f.id}>{f.id === me.id ? `Me (${f.name})` : f.name}</option>)}</select></label>}
          <label className="grid gap-2">Dish<input name="dish" className="field" required minLength={2} maxLength={80} placeholder="Pav bhaji" /></label>
          <label className="grid gap-2">Anything to add? (optional)<input name="note" className="field" maxLength={300} placeholder="For Friday dinner, not too spicy" /></label>
          <div><Submit busy="Sending…">Send request</Submit></div>
        </ActionForm>
      </div>
      <div className="grid content-start gap-12">
        <section>
          <h2 className="heading">{cook ? "Waiting for you" : "Waiting for an answer"}</h2>
          {!pending.length && <p className="mt-3 text-soft">{cook ? "Nothing to answer right now." : "No requests are waiting."}</p>}
          <ul className="mt-4 grid gap-2">
            {pending.map((r) => (
              <li key={r.id} className="card p-5">
                <p className="font-serif text-[24px] leading-[30px] tracking-tight">{r.dish}</p>
                <p className="mt-1 text-[15px] leading-6 text-soft">{r.member}{r.note && `: “${r.note}”`}</p>
                {warnings(r).map((w) => <p key={w} className="chip-warn mt-3 rounded-xl px-4 py-2 text-[15px] leading-6">{w}</p>)}
                {cook ? (
                  <ActionForm action={answerRequest} className="mt-4 grid gap-3" showOk={false}>
                    <input type="hidden" name="id" value={r.id} />
                    <input name="reply" className="field" maxLength={300} placeholder="Write a reply (optional)" aria-label={`Reply about ${r.dish}`} />
                    <div className="flex gap-2"><Submit name="intent" value="accepted" busy="Saving…">Yes, let&rsquo;s make it</Submit><Submit name="intent" value="declined" className="btn btn-quiet" busy="Saving…">Not this time</Submit></div>
                  </ActionForm>
                ) : (me.role !== "kid" || r.member_id === me.id) && (
                  <ActionForm action={withdrawRequest} className="mt-3" showOk={false}><input type="hidden" name="id" value={r.id} /><Submit className="btn btn-quiet">Take it back</Submit></ActionForm>
                )}
              </li>
            ))}
          </ul>
        </section>
        {answered.length > 0 && (
          <section>
            <h2 className="heading">Answered</h2>
            <ul className="mt-4 divide-y border-y">
              {answered.map((r) => (
                <li key={r.id} className="py-4">
                  <div className="flex items-start justify-between gap-4">
                    <span>{r.dish}<span className="block text-[15px] leading-6 text-soft">{r.member}{r.reply && `. Reply: “${r.reply}”`}</span></span>
                    <span className={`chip shrink-0 ${r.status === "accepted" ? "chip-good" : ""}`}>{r.status === "declined" ? "Not this time" : r.day && r.slot ? `${formatDay(r.day, { weekday: "short", month: "short", day: "numeric" })}, ${SLOT_NAME[r.slot].toLowerCase()}` : "Yes, not planned yet"}</span>
                  </div>
                  {cook && r.status === "accepted" && !r.day && (meals.length ? (
                    <details className="mt-2">
                      <summary className="inline-block text-[15px] underline underline-offset-4">Put it in the current plan</summary>
                      <ActionForm action={placeRequest} className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] [&>p]:sm:col-span-2">
                        <input type="hidden" name="id" value={r.id} />
                        <select name="meal" required defaultValue="" className="field" aria-label={`Which meal should become ${r.dish}?`}>
                          <option value="" disabled>Which meal should it replace?</option>
                          {meals.map((m) => <option key={m.id} value={m.id}>{formatDay(m.day, { weekday: "short", day: "numeric" })} {SLOT_NAME[m.slot].toLowerCase()}: {m.title}</option>)}
                        </select>
                        <Submit busy="Updating…">Replace it</Submit>
                      </ActionForm>
                    </details>
                  ) : <p className="text-[15px] leading-6 text-soft">It will go into the next plan.</p>)}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
