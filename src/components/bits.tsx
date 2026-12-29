import Link from "next/link";
import type { ReactNode } from "react";
import type { StoreState } from "@/lib/stores";
import { formatTime } from "@/lib/dates";
import { describeEvent } from "@/lib/timeline";

const STATES: Record<StoreState, string> = { active: "Installed", trial: "Trial", uninstalled: "Uninstalled" };

export const State = ({ of }: { of: StoreState }) => <span className={`state ${of}`}>{STATES[of]}</span>;

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

/** A wide table scrolls inside its own box on a phone, and the keyboard can reach it. */
export function Table({ label, head, children }: { label: string; head: (string | { text: string; number: true })[]; children: ReactNode }) {
  return (
    <div className="table" role="region" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            {head.map((cell) => (typeof cell === "string" ? <th key={cell} scope="col">{cell}</th> : <th key={cell.text} scope="col" className="number">{cell.text}</th>))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

type Event = { id: number; kind: string; data: unknown; occurredAt: Date; store?: { id: number; name: string } };

export function Timeline({ events }: { events: Event[] }) {
  return (
    <ol className="timeline">
      {events.map((event) => {
        const { title, detail } = describeEvent(event.kind, event.data);
        return (
          <li key={event.id} className={`event ${event.kind}`}>
            <time dateTime={event.occurredAt.toISOString()}>{formatTime(event.occurredAt)}</time>
            <div>
              <p>
                {event.store && (
                  <>
                    <Link href={`/stores/${event.store.id}`}>{event.store.name}</Link>{" "}
                  </>
                )}
                <strong>{title}</strong>
              </p>
              {detail && <p className="detail">{detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
