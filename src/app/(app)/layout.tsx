import Link from "next/link";
import type { ReactNode } from "react";
import { Nav } from "@/components/nav";
import { requireApp } from "@/lib/session";
import { signOut } from "./actions";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { app } = await requireApp();
  return (
    <>
      <a className="skip" href="#content">Skip to content</a>
      <header className="top">
        <Link href="/" className="brand" aria-label={`${app.name}, start page`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a 300-byte SVG gains nothing from the image optimizer */}
          <img src="/mark.svg" width={24} height={24} alt="" />
          <span>{app.name}</span>
        </Link>
        <Nav />
        <form action={signOut} className="sign-out">
          <button type="submit" className="link">Sign out</button>
        </form>
      </header>
      <main id="content">{children}</main>
    </>
  );
}
