import type { ReactNode } from "react";

/** The narrow page for everything outside the app: setup, sign-in, unsubscribe. */
export function Entry({ title, lead, children }: { title: string; lead?: string; children?: ReactNode }) {
  return (
    <main className="entry">
      {/* eslint-disable-next-line @next/next/no-img-element -- a 300-byte SVG gains nothing from the image optimizer */}
      <img src="/mark.svg" width={36} height={36} alt="AppCycle Lite" />
      <h1>{title}</h1>
      {lead && <p className="lead">{lead}</p>}
      {children}
    </main>
  );
}
