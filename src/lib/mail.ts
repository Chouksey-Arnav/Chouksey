import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { appUrl, env } from "./env";

let transporter: Transporter | undefined;
const mailer = () => (transporter ??= nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? "smtp.gmail.com",
  port: Number(process.env.SMTP_PORT ?? 465),
  secure: (process.env.SMTP_PORT ?? "465") === "465",
  // Google shows app passwords in groups of four; accept them pasted with the spaces.
  auth: { user: env("GMAIL_USER"), pass: env("GMAIL_APP_PASSWORD").replace(/\s/g, "") },
  connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
}));

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ");

export type Mail = { to: string; subject: string; heading: string; lines: string[]; big?: string; button?: { label: string; path: string } };

export async function sendMail(m: Mail): Promise<void> {
  const link = m.button && `${appUrl()}${m.button.path}`;
  const p = (t: string) => `<p style="margin:0 0 14px;font-size:16px;line-height:26px;color:#4a4a3d">${escape(t)}</p>`;
  await mailer().sendMail({
    from: { name: "Chouksey Kitchen", address: env("GMAIL_USER") },
    to: m.to, subject: oneLine(m.subject),
    text: [m.heading, ...(m.big ? [m.big] : []), ...m.lines, ...(link ? [`${m.button!.label}: ${link}`] : [])].join("\n\n"),
    html: `<div style="background:#f4f4ef;padding:32px 16px;font-family:Inter,Helvetica,Arial,sans-serif"><div style="max-width:480px;margin:0 auto;background:#fff;border:1px solid #cdd0c8;border-radius:16px;padding:32px">
<p style="margin:0 0 20px;font-family:Newsreader,Georgia,serif;font-size:18px;color:#0c0c09">Chouksey Kitchen</p>
<h1 style="margin:0 0 16px;font-family:Newsreader,Georgia,serif;font-weight:400;font-size:28px;line-height:34px;color:#0c0c09">${escape(m.heading)}</h1>
${m.big ? `<p style="margin:0 0 18px;font-size:36px;letter-spacing:8px;font-weight:600;color:#0c0c09">${escape(m.big)}</p>` : ""}${m.lines.map(p).join("")}
${link ? `<a href="${escape(link)}" style="display:inline-block;margin-top:6px;background:#0c0c09;color:#f7f7f2;text-decoration:none;border-radius:999px;padding:12px 22px;font-size:15px">${escape(m.button!.label)}</a>` : ""}</div></div>`,
  });
}

/** For notifications: a mail problem must never undo the thing the person just did. */
export async function trySend(m: Mail): Promise<boolean> {
  try { await sendMail(m); return true; } catch (e) { console.error("Email failed:", e instanceof Error ? e.message : e); return false; }
}
