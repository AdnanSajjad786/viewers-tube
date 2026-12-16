import { prisma } from "./src/lib/prisma";

async function main() {
  const rows = await prisma.storageConnection.findMany({
    where: { status: "VERIFIED" },
    select: {
      id: true,
      label: true,
      region: true,
      bucketName: true,
      prefix: true,
      status: true,
      isDefault: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });

  console.log("VERIFIED_CONNECTION_COUNT:", rows.length);
  for (const row of rows) {
    console.log(JSON.stringify(row, (_key, value) =>
      value instanceof Date ? value.toISOString() : value
    ));
  }
}

main()
  .catch((error) => {
    console.error("READ_ONLY_INSPECTION_FAILED:", error?.name ?? "Error");
    console.error(String(error?.message ?? error).replace(/[\r\n]+/g, " "));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
