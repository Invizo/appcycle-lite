import Link from "next/link";
import { Entry } from "@/components/entry";

export default function NotFound() {
  return (
    <Entry title="There is nothing here" lead="The address may be mistyped, or what it showed was deleted.">
      <Link href="/" className="button">Go to the start page</Link>
    </Entry>
  );
}
