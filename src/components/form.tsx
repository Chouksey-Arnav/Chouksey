"use client";
import { LoaderCircle } from "lucide-react";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { Result } from "@/actions/types";

/** A form wired to a server action that shows its answer in plain words underneath. */
export function ActionForm({ action, children, className, resetOnOk, confirm, showOk = true }: {
  action: (prev: Result, form: FormData) => Promise<Result>; children: ReactNode; className?: string; resetOnOk?: boolean; confirm?: string; showOk?: boolean;
}) {
  const [state, run] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  // React clears forms after every action. Keep what was typed when the answer is a problem.
  const typed = useRef<FormData | null>(null);
  useEffect(() => {
    const form = ref.current;
    if (!state || !form) return;
    if (state.ok && resetOnOk) { form.reset(); return; }
    const data = typed.current;
    if (!data) return;
    for (const el of Array.from(form.elements)) {
      if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) el.checked = data.getAll(el.name).includes(el.value);
      else if ((el instanceof HTMLInputElement && el.type !== "hidden") || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
        const value = el.name && data.get(el.name);
        if (typeof value === "string") el.value = value;
      }
    }
  }, [state, resetOnOk]);
  return (
    <form ref={ref} className={className} action={(data) => { typed.current = data; run(data); }}
      onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
      {children}
      {state?.message && (!state.ok || showOk) && (
        <p role={state.ok ? "status" : "alert"} className={`mt-3 basis-full rounded-xl px-4 py-2 text-[15px] leading-6 ${state.ok ? "chip-good" : "chip-bad"}`}>{state.message}</p>
      )}
    </form>
  );
}

export function Submit({ children, busy, className = "btn btn-main", ...rest }: { children: ReactNode; busy?: string; className?: string; name?: string; value?: string; "aria-label"?: string; title?: string; formNoValidate?: boolean }) {
  const { pending, data } = useFormStatus();
  const mine = pending && (!rest.name || data?.get(rest.name) === rest.value);
  return (
    <button type="submit" disabled={pending} className={className} {...rest}>
      {mine ? <><LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden />{busy ?? (rest["aria-label"] ? null : children)}</> : children}
    </button>
  );
}
