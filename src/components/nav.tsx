"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  ["/", "Today"],
  ["/stores", "Stores"],
  ["/partners", "Partners"],
  ["/emails", "Emails"],
  ["/listing", "Listing"],
  ["/settings", "Settings"],
] as const;

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label="Main">
      {PAGES.map(([href, label]) => {
        const inside = href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
        return (
          <Link key={href} href={href} aria-current={inside ? (path === href ? "page" : "true") : undefined}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
