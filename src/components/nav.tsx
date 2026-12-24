"use client";
import { CookingPot, MessageCircleHeart, Refrigerator, ShoppingBasket, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Meals", icon: CookingPot },
  { href: "/pantry", label: "Kitchen", icon: Refrigerator },
  { href: "/shopping", label: "Shopping", icon: ShoppingBasket },
  { href: "/requests", label: "Requests", icon: MessageCircleHeart },
  { href: "/family", label: "Family", icon: Users },
];

function useLinks(kid: boolean) {
  const path = usePathname();
  return LINKS.filter((l) => !kid || l.href === "/" || l.href === "/requests").map((l) => ({
    ...l, active: l.href === "/" ? path === "/" || path.startsWith("/meals") || path === "/plan" : path.startsWith(l.href),
  }));
}
const Count = ({ n }: { n: number }) => <span className="grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1.5 text-[11px] leading-none text-paper" aria-label={`${n} waiting`}>{n}</span>;

export function TopLinks({ kid, waiting }: { kid: boolean; waiting: number }) {
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
      {useLinks(kid).map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.active ? "page" : undefined}
          className={`flex items-center gap-2 rounded-full px-4 py-1 text-[15px] ${l.active ? "bg-tint-2" : "hover:bg-tint-2"}`}>
          {l.label}{l.href === "/requests" && waiting > 0 && <Count n={waiting} />}
        </Link>
      ))}
    </nav>
  );
}

export function BottomTabs({ kid, waiting }: { kid: boolean; waiting: number }) {
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-page pb-[env(safe-area-inset-bottom)] md:hidden">
      {useLinks(kid).map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.active ? "page" : undefined}
          className={`relative flex flex-1 flex-col items-center gap-0.5 pb-2 pt-2.5 text-[12px] leading-4 ${l.active ? "font-medium text-ink" : "text-soft"}`}>
          <l.icon className="size-6" strokeWidth={l.active ? 2 : 1.5} aria-hidden />{l.label}
          {l.href === "/requests" && waiting > 0 && <span className="absolute left-1/2 top-1 ml-1.5"><Count n={waiting} /></span>}
        </Link>
      ))}
    </nav>
  );
}
