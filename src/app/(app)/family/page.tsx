import type { Metadata } from "next";
import { removePerson, savePerson, saveSettings } from "@/actions/family";
import { ActionForm, Submit } from "@/components/form";
import { requireMember } from "@/lib/auth";
import { missingAi } from "@/lib/env";
import { ALLERGENS } from "@/lib/foods";
import { getFamily, getSettings, missingDetails, type Member } from "@/lib/queries";

export const metadata: Metadata = { title: "Family" };
const ROLE = { cook: "Cook", adult: "Parent", kid: "Kid" }, DIET = { veg: "Vegetarian", egg: "Vegetarian, eats eggs", nonveg: "Eats non-veg" };
const ZONES = [["America/New_York", "Eastern"], ["America/Chicago", "Central"], ["America/Denver", "Mountain"], ["America/Phoenix", "Arizona"], ["America/Los_Angeles", "Pacific"], ["Europe/London", "UK"], ["Asia/Dubai", "Dubai"], ["Asia/Kolkata", "India"], ["Asia/Singapore", "Singapore"], ["Australia/Sydney", "Sydney"]] as const;

function PersonForm({ person }: { person?: Member }) {
  return (
    <ActionForm action={savePerson} resetOnOk={!person} className="grid gap-4 pb-6">
      {person && <input type="hidden" name="id" value={person.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5">Name<input name="name" required maxLength={40} className="field" defaultValue={person?.name} /></label>
        <label className="grid gap-1.5">Role<select name="role" className="field" defaultValue={person?.role ?? "kid"}><option value="kid">Kid</option><option value="adult">Parent</option><option value="cook">Cook (plans and decides)</option></select></label>
        <label className="grid gap-1.5">Age<input name="age" type="number" inputMode="numeric" min={1} max={110} required className="field" defaultValue={person?.needs_details ? "" : person?.age} /></label>
        <label className="grid gap-1.5">Sex, for nutrition targets<select name="sex" className="field" defaultValue={person?.sex ?? ""}><option value="">Rather not say</option><option value="female">Female</option><option value="male">Male</option></select></label>
        <label className="grid gap-1.5">Eats<select name="diet" className="field" defaultValue={person?.diet ?? "veg"}>{Object.entries(DIET).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="grid gap-1.5">Email, to sign in (optional)<input name="email" type="email" className="field" defaultValue={person?.email ?? ""} /></label>
      </div>
      <fieldset><legend>Allergies</legend>
        <p className="text-[15px] leading-6 text-soft">Foods ticked here are left out of every meal for the whole family.</p>
        <div className="mt-2 flex flex-wrap gap-2">{ALLERGENS.map((a) => <label key={a} className="flex min-h-11 items-center gap-2 rounded-full bg-tint-2 px-4 text-[15px] capitalize"><input type="checkbox" className="check !size-4" name="allergies" value={a} defaultChecked={person?.allergies.includes(a)} />{a}</label>)}</div></fieldset>
      <label className="grid gap-1.5">Doesn&rsquo;t like<input name="dislikes" maxLength={300} className="field" defaultValue={person?.dislikes} placeholder="Karela, too much spice" /></label>
      <div><Submit busy="Saving…">{person ? "Save" : "Add person"}</Submit></div>
    </ActionForm>
  );
}

export default async function Family() {
  const me = await requireMember("cook", "adult"), cook = me.role === "cook";
  const [family, s] = await Promise.all([getFamily(), getSettings()]);
  const area = (name: keyof typeof s, label: string, hint: string) => (
    <label className="grid gap-1.5">{label}<span className="-mt-1.5 text-[15px] leading-6 text-soft">{hint}</span><textarea name={name} rows={3} maxLength={600} className="field" defaultValue={s[name]} disabled={!cook} /></label>
  );
  const describe = (m: Member) => m.needs_details ? "Needs an age and any allergies" : [ROLE[m.role], `${m.age} years`, DIET[m.diet], m.allergies.length ? `Allergic to ${m.allergies.join(", ")}` : "", m.email ? "" : "No email, so a parent asks for them"].filter(Boolean).join(" · ");
  const unchecked = missingDetails(family);
  const missing = cook ? missingAi() : [];
  return (
    <>
      <h1 className="title">Our family</h1>
      <p className="mt-4 max-w-xl text-soft">Ages, allergies and habits shape every plan.{!cook && " Only the cook can change these."}</p>
      {unchecked && <p className="chip-warn mt-6 max-w-xl rounded-xl px-4 py-3 text-[15px] leading-6">Before planning meals, {cook ? "open each of these people, check their name, role, age and allergies, and press Save" : "the cook needs to add ages and allergies for"}: {unchecked}.</p>}
      {missing.length > 0 && <p className="chip-warn mt-6 max-w-xl rounded-xl px-4 py-3 text-[15px] leading-6">Still to add in Vercel: {missing.join(" and ")}. {missing.includes("GEMINI_API_KEY") ? "Photo reading won’t work until then." : "Gemini will do all the planning until then."}</p>}
      <div className="mt-10 grid gap-14 lg:grid-cols-2 lg:gap-20">
        <section>
          <h2 className="heading">People</h2>
          <ul className="mt-4 border-t">
            {family.map((m) => (
              <li key={m.id} className="border-b">
                {cook ? (
                  <details className="group"><summary className="flex items-center justify-between gap-4 py-4"><span>{m.name}<span className="block text-[15px] leading-6 text-soft">{describe(m)}</span></span><span className="text-2xl font-light transition-transform group-open:rotate-45" aria-hidden>+</span></summary>
                    <PersonForm key={JSON.stringify(m)} person={m} />
                    {m.id !== me.id && <ActionForm action={removePerson} className="-mt-2 pb-6" confirm={`Remove ${m.name}? Their requests will be deleted too.`}><input type="hidden" name="id" value={m.id} /><Submit className="btn btn-plain text-[rgb(136_19_55)]">Remove {m.name}</Submit></ActionForm>}
                  </details>
                ) : <div className="py-4">{m.name}<span className="block text-[15px] leading-6 text-soft">{describe(m)}</span></div>}
              </li>
            ))}
          </ul>
          {cook && <details className="card mt-6 px-5" open><summary className="py-4">Add someone</summary><PersonForm /></details>}
        </section>
        <section id="habits" className="scroll-mt-24">
          <h2 className="heading">How we eat</h2>
          <ActionForm action={saveSettings} className="mt-4 grid gap-5">
            {area("breakfast_favourites", "Usual breakfasts", "What you normally make in the morning.")}
            {area("priorities", "What matters most", "More protein, less oil, easy on the stomach, and so on.")}
            {area("routine", "A normal day", "How much time you have, and which days are busy.")}
            {area("staples", "Always in the house", "These never go on the shopping list. Put commas between them.")}
            <label className="grid gap-1.5">Time zone<select name="timezone" className="field" defaultValue={s.timezone} disabled={!cook}>
              {!ZONES.some(([z]) => z === s.timezone) && <option>{s.timezone}</option>}{ZONES.map(([z, name]) => <option key={z} value={z}>{name}</option>)}</select></label>
            {cook && <div><Submit busy="Saving…">Save</Submit></div>}
          </ActionForm>
        </section>
      </div>
    </>
  );
}
