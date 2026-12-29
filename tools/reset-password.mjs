// Gives the owner a new random password and ends all sessions. Run it on the server.
import { randomBytes, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
try {
  const owner = await db.owner.findFirst();
  if (!owner) {
    console.error("There is no owner yet. Open the app and set it up.");
    process.exitCode = 1;
  } else {
    const password = randomBytes(12).toString("base64url");
    const salt = randomBytes(16);
    // The same values as in src/lib/crypto.ts.
    const key = scryptSync(password.normalize("NFKC"), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
    await db.$transaction([
      db.owner.update({ where: { id: owner.id }, data: { passwordHash: `scrypt$${salt.toString("base64")}$${key.toString("base64")}` } }),
      db.session.deleteMany({ where: { ownerId: owner.id } }),
    ]);
    console.log(`New password for ${owner.email}: ${password}\nIt is shown only now. All devices are signed out. Change it under Settings.`);
  }
} finally {
  await db.$disconnect();
}
