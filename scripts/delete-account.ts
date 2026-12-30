/**
 * Operator command for a verified account-deletion request.
 *   node --env-file=.env --import tsx scripts/delete-account.ts --email person@example.com
 * The default is a dry run. Add --confirm to permanently delete the account.
 */
import { prisma } from "../src/lib/prisma";
import { deleteUserAccount } from "../src/lib/account-deletion";

async function main() {
  const args = process.argv.slice(2);
  const index = args.indexOf("--email");
  const email = index >= 0 ? (args[index + 1] ?? "").trim().toLowerCase() : "";
  if (!email || email.startsWith("--")) {
    throw new Error("Usage: scripts/delete-account.ts --email <address> [--confirm]");
  }
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) {
    console.log("No account found for that email address.");
    return;
  }
  if (!args.includes("--confirm")) {
    const [sellerTips, broadcastRecipients, sellerAiPrefs, broadcastOptOuts, passwordResetTokens] = await Promise.all([
      prisma.sellerTip.count({ where: { userId: user.id } }),
      prisma.broadcastRecipient.count({ where: { userId: user.id } }),
      prisma.sellerAiPrefs.count({ where: { userId: user.id } }),
      prisma.broadcastOptOut.count({ where: { userId: user.id } }),
      prisma.passwordResetToken.count({ where: { userId: user.id } }),
    ]);
    console.log(
      JSON.stringify(
        { dryRun: true, userId: user.id, sellerTips, broadcastRecipients, sellerAiPrefs, broadcastOptOuts, passwordResetTokens },
        null,
        2,
      ),
    );
    console.log("Nothing was deleted. Add --confirm to permanently delete this account and its data.");
    return;
  }
  console.log(JSON.stringify(await deleteUserAccount(user.id), null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
