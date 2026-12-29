// Runs the database tests against a throwaway PostgreSQL in Docker, or against TEST_DATABASE_URL, whose data they delete.
import { spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const run = (command, args, options) => spawnSync(command, args, { encoding: "utf8", ...options });
const name = `appcycle-lite-test-${process.pid}`;
let url = process.env.TEST_DATABASE_URL;
let started = false;

function stop() {
  if (started) run("docker", ["rm", "-f", name]);
  started = false;
}
process.on("SIGINT", () => {
  stop();
  process.exit(130);
});

if (!url) {
  const { status, stderr } = run("docker", ["run", "-d", "--rm", "--name", name, "-e", "POSTGRES_PASSWORD=test", "-e", "POSTGRES_DB=test", "-p", "127.0.0.1::5432", "--tmpfs", "/var/lib/postgresql/data", "postgres:17"]);
  if (status !== 0) {
    console.error(`PostgreSQL did not start in Docker. Start Docker, or set TEST_DATABASE_URL to an empty database.\n${stderr}`);
    process.exit(1);
  }
  started = true;
  const port = run("docker", ["port", name, "5432"]).stdout.trim().split(":").pop();
  url = `postgresql://postgres:test@127.0.0.1:${port}/test`;
  // Over TCP, because during its first start PostgreSQL answers on its socket and then restarts.
  for (let attempt = 0; attempt < 60; attempt++) {
    if (run("docker", ["exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]).status === 0) break;
    await sleep(500);
  }
}

const env = { ...process.env, DATABASE_URL: url, APP_URL: "http://localhost:3020", APP_SECRET: "test-secret-with-at-least-32-characters", SETUP_CODE: "test-setup-code", SMTP_URL: "", MAIL_FROM: "", SOURCE_CODE_URL: "" };
let status = run(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { env, stdio: "inherit" }).status;
// One file at a time: they share the database.
if (status === 0) status = run(process.execPath, ["--import", "tsx", "--test", "--test-concurrency=1", ...process.argv.slice(2), "tests/db/*.test.ts"], { env, stdio: "inherit" }).status;
stop();
process.exit(status ?? 1);
