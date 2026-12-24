"use client";
import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";

const STEPS = ["Looking at what's in the kitchen", "Choosing dishes the family likes", "Balancing protein, iron and calcium", "Checking allergies and portions", "Nearly there. Bigger plans take a little longer"];

/** Shown while the plan is being made, so a one-minute wait doesn't look like a frozen page. */
export function PlanningStatus() {
  const { pending } = useFormStatus();
  return pending ? <Steps /> : null;
}
function Steps() {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((x) => Math.min(x + 1, STEPS.length - 1)), 9000); return () => clearInterval(t); }, []);
  return <p role="status" className="card px-5 py-4">{STEPS[n]}…<span className="block text-[15px] leading-6 text-soft">This usually takes under a minute. Please keep this page open.</span></p>;
}
