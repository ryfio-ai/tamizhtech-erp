import prisma from "@/lib/prisma";

const apply = process.argv.includes("--apply");

async function main() {
  const cancelledWithBalance = await prisma.invoice.findMany({
    where: {
      status: "CANCELLED",
      balance: { not: 0 },
    },
    select: {
      id: true,
      invoiceNo: true,
      clientName: true,
      total: true,
      paidAmount: true,
      balance: true,
    },
    orderBy: { createdAt: "desc" },
  });

  console.log(
    `[zeroCancelledInvoiceBalances] Mode=${apply ? "APPLY" : "DRY-RUN"} Found=${cancelledWithBalance.length}`
  );
  for (const inv of cancelledWithBalance) {
    console.log(
      `  - ${inv.invoiceNo} (${inv.clientName}): balance=${inv.balance} paise (₹${(inv.balance / 100).toFixed(2)})`
    );
  }

  if (apply && cancelledWithBalance.length > 0) {
    const res = await prisma.invoice.updateMany({
      where: {
        status: "CANCELLED",
        balance: { not: 0 },
      },
      data: { balance: 0 },
    });
    console.log(`[zeroCancelledInvoiceBalances] Updated ${res.count} cancelled invoice(s) to balance = 0.`);
  }
}

main()
  .catch((err) => {
    console.error("[zeroCancelledInvoiceBalances] Error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
