import { redirect } from "next/navigation";
import { ActionForm, Field, FormMessage, Submit } from "@/components/form";
import { Entry } from "@/components/entry";
import { isSetUp } from "@/lib/access";
import { currentOwner } from "@/lib/session";
import { enter } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function SignInPage() {
  if (await currentOwner()) redirect("/");
  if (!(await isSetUp())) redirect("/setup");
  return (
    <Entry title="Sign in">
      <ActionForm action={enter} className="stack">
        <Field label="Email" name="email" type="email" autoComplete="username" />
        <Field label="Password" name="password" type="password" autoComplete="current-password" />
        <FormMessage />
        <Submit busy="Signing in…">Sign in</Submit>
      </ActionForm>
      <p className="hint">
        Forgot it? Run <code>tools/lite.sh reset-password</code> on the server. It prints a new one.
      </p>
    </Entry>
  );
}
