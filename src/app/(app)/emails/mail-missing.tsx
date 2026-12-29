export function MailMissing({ missing }: { missing: string[] }) {
  return (
    <p className="message plain-note">
      No mail server is set up, so emails cannot be turned on. Add{" "}
      {missing.map((name, index) => (
        <span key={name}>{index > 0 && " and "}<code>{name}</code></span>
      ))}{" "}
      to the settings of your server and restart it.
    </p>
  );
}
