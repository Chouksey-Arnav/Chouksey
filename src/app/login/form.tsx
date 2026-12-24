"use client";
import { useActionState } from "react";
import { login, type LoginState } from "@/actions/auth";
import { Submit } from "@/components/form";

export function LoginForm() {
  const [state, run] = useActionState<LoginState, FormData>(login, { step: "email", email: "", message: "" });
  return (
    <form action={run} className="mt-8 grid max-w-sm gap-4">
      {state.step === "email" ? (
        <>
          <label className="grid gap-2"><span>Your email</span>
            <input key="email" className="field" name="email" type="email" autoComplete="email" inputMode="email" required autoFocus defaultValue={state.email} placeholder="you@example.com" /></label>
          <Submit busy="Sending…">Email me a code</Submit>
        </>
      ) : (
        <>
          <p className="text-soft">Check the inbox for <span className="break-all text-ink">{state.email}</span>. If it&rsquo;s in the family list, a 6-number code is on its way. If not, an email will say so. It can take a minute, so check spam too.</p>
          <label className="grid gap-2"><span>Code</span>
            <input key="code" className="field text-center text-2xl tracking-[0.4em]" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus /></label>
          <Submit name="intent" value="verify" busy="Checking…">Sign in</Submit>
          <div className="flex flex-wrap gap-1">
            <Submit name="intent" value="resend" className="btn btn-plain" busy="Sending…" formNoValidate>Send a new code</Submit>
            <Submit name="intent" value="restart" className="btn btn-plain" formNoValidate>Change email</Submit>
          </div>
        </>
      )}
      {state.message && <p role="alert" className="chip-warn rounded-xl px-4 py-2 text-[15px] leading-6">{state.message}</p>}
    </form>
  );
}
