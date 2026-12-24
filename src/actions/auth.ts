"use server";
import { redirect } from "next/navigation";
import { checkCode, normalEmail, sendCode, signOut } from "@/lib/auth";
import { missingRequired } from "@/lib/env";

export type LoginState = { step: "email" | "code"; email: string; message: string };

export async function login(prev: LoginState, form: FormData): Promise<LoginState> {
  if (missingRequired().length) return { ...prev, message: "The app isn't fully set up yet." };
  const email = normalEmail(form.get("email") ?? prev.email);
  const intent = form.get("intent");
  if (intent === "restart") return { step: "email", email, message: "" };
  if (intent === "verify") {
    const result = await checkCode(email, String(form.get("code") ?? "").replace(/\D/g, ""));
    if (!result.ok) return { step: "code", email, message: result.message };
    redirect("/");
  }
  const result = await sendCode(email);
  if (!result.ok) return { step: prev.step, email, message: result.message };
  return { step: "code", email, message: prev.step === "code" ? "A new code is on its way." : "" };
}

export async function logout() {
  await signOut();
  redirect("/login");
}
