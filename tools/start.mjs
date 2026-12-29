// Starts a copy: updates the database, then runs the web server. The timer for emails runs inside the server.
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const missing = ["APP_URL", "APP_SECRET", "SETUP_CODE", "DATABASE_URL"].filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.error(`AppCycle Lite cannot start. These settings are missing: ${missing.join(", ")}.\n.env.example explains each one.`);
  process.exit(1);
}

// Without CHECKPOINT_DISABLE, Prisma's command reports its version and the system to its maker each time.
const quiet = { ...process.env, CHECKPOINT_DISABLE: "1" };
const migrate = () => spawnSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { stdio: "inherit", env: quiet }).status === 0;
let ready = migrate();
// The database may still be starting.
for (let attempt = 1; !ready && attempt < 5; attempt++) {
  await new Promise((resolve) => setTimeout(resolve, 3000));
  ready = migrate();
}
if (!ready) {
  console.error("The database could not be updated, so AppCycle Lite does not start. The lines above say why.");
  process.exit(1);
}

const port = process.env.PORT ?? "3000";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "0.0.0.0", "-p", port], { stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));
server.on("exit", (code) => process.exit(code ?? 0));
