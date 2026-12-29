import { redirect } from "next/navigation";
import { ActionForm, Field, FormMessage, Submit } from "@/components/form";
import { Entry } from "@/components/entry";
import { isSetUp } from "@/lib/access";
import { claim } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Set up" };

export default async function SetupPage() {
  if (await isSetUp()) redirect("/sign-in");
  return (
    <Entry title="Set up your copy" lead="One account for you, one app to follow. This page closes for good once you are done.">
      <ActionForm action={claim} className="stack">
        <Field label="Setup code" name="code" autoComplete="off" spellCheck={false} hint="Printed when you started AppCycle Lite. It is SETUP_CODE in your settings." />
        <Field label="Your app's name" name="appName" autoComplete="off" />
        <Field label="Its Shopify App Store listing" name="listing" inputMode="url" placeholder="https://apps.shopify.com/your-app" />
        <Field label="Your email" name="email" type="email" autoComplete="username" />
        <Field label="Password" name="password" type="password" autoComplete="new-password" hint="At least 10 characters." />
        <FormMessage />
        <Submit busy="Setting up…">Create my account</Submit>
      </ActionForm>
    </Entry>
  );
}
