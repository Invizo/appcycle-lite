// Fails when a tracked or new text file contains an em dash.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" }).split("\n");
const problems = files
  .filter((file) => /\.(tsx?|mjs|json|md|css|ya?ml|sh|sql|html|prisma|example)$/.test(file) && file !== "pnpm-lock.yaml")
  .flatMap((file) => readFileSync(file, "utf8").split("\n").flatMap((line, index) => (line.includes("\u2014") ? [`${file}:${index + 1}`] : [])));

if (problems.length) {
  console.error(`Em dash found. Use a comma, a colon or a full stop:\n${problems.join("\n")}`);
  process.exit(1);
}
console.log("Texts are fine.");
