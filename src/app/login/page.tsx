import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentMember } from "@/lib/auth";
import { missingRequired } from "@/lib/env";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function Login() {
  const missing = missingRequired();
  if (!missing.length && (await currentMember())) redirect("/");
  return (
    <main className="mx-auto grid min-h-dvh max-w-6xl items-center gap-10 px-6 py-10 md:grid-cols-2">
      <div>
        <p className="font-serif text-2xl font-medium tracking-tight">Chouksey Kitchen</p>
        <h1 className="title mt-10">What&rsquo;s cooking this week?</h1>
        <p className="mt-4 max-w-md text-soft">The family meal plan, the shopping list, and a place to ask for your favourites.</p>
        {missing.length ? (
          <div className="card mt-8 max-w-md p-6">
            <h2 className="text-lg">Almost ready</h2>
            <p className="mt-1 text-soft">Add these settings in Vercel, then redeploy:</p>
            <ul className="mt-3 grid gap-1">{missing.map((m) => <li key={m}><code className="chip font-mono">{m}</code></li>)}</ul>
          </div>
        ) : <LoginForm />}
      </div>
      <div className="panel panel-lunch hidden h-[560px] rounded-2xl pl-14 pt-14 md:block" aria-hidden>
        <div className="h-full rounded-tl-lg bg-paper p-8">
          <p className="text-soft">Tonight</p>
          <p className="heading mt-1">Palak paneer with roti</p>
          <ul className="mt-6 divide-y border-y">{["Spinach", "Paneer", "Whole wheat flour", "Tomato", "Curd"].map((i) => <li key={i} className="py-2.5">{i}</li>)}</ul>
        </div>
      </div>
    </main>
  );
}
