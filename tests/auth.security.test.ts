import { beforeEach, describe, expect, it, vi } from "vitest";

// Security checks for sign-in: who gets a code, who doesn't, and that it can't be used to spam or to guess.
const world = vi.hoisted(() => ({
  member: false, recent: 0, last_hour: 0, by_ip: 0, told: 0, told_all: 0, mailWorks: true, released: [] as unknown[][],
  codeRow: undefined as { id: string; code_hash: string | null } | undefined,
  inserted: [] as unknown[][], mails: [] as { to: string; subject: string; big?: string; lines: string[] }[], cookies: [] as unknown[][], joined: [] as unknown[][],
}));
vi.mock("@/lib/db", () => {
  const sql: any = (parts: TemplateStringsArray, ...values: unknown[]) => {
    const q = parts.join("?");
    if (q.includes("select id from members where email")) return Promise.resolve(world.member ? [{ id: "m1" }] : []);
    if (q.includes("insert into members")) world.joined.push(values);
    if (q.includes("as recent")) return Promise.resolve([world]);
    if (q.includes("insert into login_codes")) { world.inserted.push(values); return Promise.resolve([{ id: "7" }]); }
    if (q.includes("set told = false")) world.released.push(values);
    if (q.includes("set attempts = attempts + 1")) return Promise.resolve(world.codeRow ? [world.codeRow] : []);
    if (q.includes("set consumed_at")) return Promise.resolve([{ id: "1" }]);
    if (q.includes("insert into sessions")) return Promise.resolve([{ member_id: "m1" }]);
    return Promise.resolve([]);
  };
  sql.begin = (fn: (tx: unknown) => unknown) => fn(sql);
  return { db: () => sql };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-real-ip": "1.2.3.4" }), cookies: async () => ({ set: (...a: unknown[]) => world.cookies.push(a) }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));
vi.mock("@/lib/mail", () => { const send = async (m: any) => { world.mails.push(m); return world.mailWorks; }; return { sendMail: send, trySend: send }; });

import { checkCode, listedEmails, sendCode } from "@/lib/auth";

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", "test"); vi.stubEnv("COOK_EMAIL", "cook@test.dev");
  Object.assign(world, { mailWorks: true, released: [], member: false, recent: 0, last_hour: 0, by_ip: 0, told: 0, told_all: 0, codeRow: undefined, inserted: [], mails: [], cookies: [], joined: [] });
});

describe("asking for a sign-in code", () => {
  it("emails family a code and stores only its hash", async () => {
    world.member = true;
    expect(await sendCode("dad@test.dev")).toEqual({ ok: true });
    const code = world.mails[0]!.big!;
    expect(code).toMatch(/^\d{6}$/);
    expect(world.inserted[0]![2]).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(world.inserted)).not.toContain(code);
  });
  it("tells a stranger by email, without a code, and gives the screen the same answer as family", async () => {
    expect(await sendCode("stranger@x.com")).toEqual({ ok: true });
    expect(world.mails).toHaveLength(1);
    expect(world.mails[0]).toMatchObject({ to: "stranger@x.com" });
    expect(JSON.stringify(world.mails[0])).not.toMatch(/\d{6}/);
    expect(world.inserted[0]![2]).toBeNull();
  });
  it.each([["the same address within the hour", { last_hour: 1, told: 1 }], ["more than 20 strangers in a day", { told_all: 20 }]])("sends nothing for %s, and doesn't say so", async (_, state) => {
    Object.assign(world, state);
    expect(await sendCode("stranger@x.com")).toEqual({ ok: true });
    expect(world.mails).toHaveLength(0);
    expect(world.inserted[0]![3]).toBe(false);
  });
  it("counts the emails sent to strangers, not their attempts", async () => {
    world.last_hour = 3;
    await sendCode("stranger@x.com");
    expect(world.mails).toHaveLength(1);
    expect(world.inserted[0]![3]).toBe(true);
  });
  it.each([[true, []], [false, [["7"]]]])("gives the allowance back only when the email fails (sent: %s)", async (works, released) => {
    world.mailWorks = works;
    expect(await sendCode("stranger@x.com")).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r));
    expect(world.released).toEqual(released);
  });
  it("still emails family when the stranger limit is used up", async () => {
    Object.assign(world, { member: true, told_all: 500 });
    await sendCode("dad@test.dev");
    expect(world.mails[0]!.big).toMatch(/^\d{6}$/);
  });
  it.each([{ recent: 1 }, { last_hour: 6 }, { by_ip: 25 }])("refuses family and strangers alike past a limit: %o", async (state) => {
    for (const member of [true, false]) { Object.assign(world, state, { member }); expect(await sendCode("a@test.dev")).toMatchObject({ ok: false }); }
    expect(world.mails).toHaveLength(0); expect(world.inserted).toHaveLength(0);
  });
  it.each(["a@x.com,b@x.com", "a@x.com\nBcc: b@x.com", "<a@x.com>", "nope"])("refuses %j as an address", async (email) => {
    expect(await sendCode(email)).toMatchObject({ ok: false });
    expect(world.mails).toHaveLength(0);
  });
});

describe("the family list in COOK_EMAIL", () => {
  it("reads one address, or several in any tidy or untidy form", () => {
    expect(listedEmails()).toEqual(["cook@test.dev"]);
    vi.stubEnv("COOK_EMAIL", " Cook@test.dev, dad@test.dev;kid@test.dev\n dad@test.dev, oops ");
    expect(listedEmails()).toEqual(["cook@test.dev", "dad@test.dev", "kid@test.dev"]);
  });
  it("adds everyone when any of them asks, with details still to fill in, and never for a stranger", async () => {
    vi.stubEnv("COOK_EMAIL", "cook@test.dev,dad@test.dev");
    await sendCode("stranger@x.com");
    expect(world.joined).toEqual([]);
    await sendCode("dad@test.dev");
    expect(world.joined).toEqual([["cook@test.dev"], ["cook", "cook@test.dev"], ["dad", "dad@test.dev"]]);
  });
});

describe("entering a code", () => {
  it("never signs in a stranger, whatever they type", async () => {
    world.codeRow = { id: "1", code_hash: null };
    expect(await checkCode("stranger@x.com", "000000")).toMatchObject({ ok: false });
    expect(world.cookies).toHaveLength(0);
  });
  it("accepts only the right code for that address, in a cookie scripts can't read", async () => {
    world.member = true;
    await sendCode("dad@test.dev");
    const code = world.mails[0]!.big!;
    world.codeRow = { id: "1", code_hash: world.inserted[0]![2] as string };
    expect(await checkCode("dad@test.dev", code === "123456" ? "654321" : "123456")).toMatchObject({ ok: false });
    expect(await checkCode("mom@test.dev", code)).toMatchObject({ ok: false });
    expect(world.cookies).toHaveLength(0);
    expect(await checkCode("dad@test.dev", code)).toEqual({ ok: true });
    expect(world.cookies[0]![2]).toMatchObject({ httpOnly: true, sameSite: "lax" });
  });
});
