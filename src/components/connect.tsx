import { ActionForm, Field, FormMessage, Submit } from "@/components/form";
import { addKey } from "@/app/(app)/actions";
import { env } from "@/lib/env";
import { REPOSITORY_URL } from "@/lib/limits";

/** What an owner sees before the first store: make a key, then send one install. */
export function Connect({ slug }: { slug: string }) {
  const call = `curl ${env().APP_URL}/api/v1/merchants/install \\
  -H "Authorization: Bearer YOUR_TRACKING_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"appSlug":"${slug}","shop":"example.myshopify.com",
       "merchantName":"Example Store","planName":"Pro"}'`;
  return (
    <ol className="steps">
      <li>
        <h2>Make a tracking key</h2>
        <p>It can only send events. It cannot read anything.</p>
        <ActionForm action={addKey} className="stack narrow">
          <input type="hidden" name="kind" value="TRACKING" />
          <Field label="Where will it be used?" name="label" defaultValue="My app's server" />
          <FormMessage />
          <Submit busy="Making it…">Make the key</Submit>
        </ActionForm>
      </li>
      <li>
        <h2>Send one install</h2>
        <p>Try it from a terminal. You can delete the example store afterwards.</p>
        <pre tabIndex={0} aria-label="Example request"><code>{call}</code></pre>
      </li>
      <li>
        <h2>Call it from your app</h2>
        <p>
          Send the same request after each sign-in of a store, and the other two on uninstall and on each charge.{" "}
          <a href={`${REPOSITORY_URL}/blob/main/docs/tracking.md`}>The tracking guide</a> has code for all of them.
        </p>
      </li>
    </ol>
  );
}
