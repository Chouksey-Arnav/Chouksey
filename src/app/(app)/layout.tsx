import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/actions/auth";
import { BottomTabs, TopLinks } from "@/components/nav";
import { requireMember } from "@/lib/auth";
import { missingRequired } from "@/lib/env";
import { getRequests } from "@/lib/queries";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // planning a whole week can take a couple of minutes

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (missingRequired().length) redirect("/login");
  const me = await requireMember();
  const kid = me.role === "kid";
  const waiting = me.role === "cook" ? (await getRequests()).filter((r) => r.status === "pending").length : 0;
  return (
    <>
      <header className="sticky top-0 z-20 bg-page">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 md:h-20 md:px-6">
          <Link href="/" className="font-serif text-[22px] font-medium tracking-tight">Chouksey Kitchen</Link>
          <TopLinks kid={kid} waiting={waiting} />
          <form action={logout} className="flex items-center gap-1">
            <span className="hidden text-[15px] text-soft lg:inline">{me.name}</span>
            <button className="btn btn-plain -mr-3 md:mr-0">Sign out</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-32 pt-6 md:px-6 md:pb-24 md:pt-12">{children}</main>
      <BottomTabs kid={kid} waiting={waiting} />
    </>
  );
}
