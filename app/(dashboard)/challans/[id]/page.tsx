import React from "react";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getDeliveryChallanById } from "@/lib/challanService";
import { DeliveryChallanView } from "@/components/challans/DeliveryChallanView";
import { resolveDocumentIssuer } from "@/lib/issuerSnapshotService";

export const dynamic = "force-dynamic";

export default async function ChallanDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return notFound();
  }

  const challan = await getDeliveryChallanById(params.id);
  if (!challan) {
    return notFound();
  }

  const resolvedIssuer = await resolveDocumentIssuer({
    docType: "CHALLAN",
    documentId: params.id,
    documentDate: challan.issuedAt || challan.date || challan.createdAt,
    isDraft: challan.status === "DRAFT",
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <DeliveryChallanView challan={challan} client={challan.client} company={resolvedIssuer.company} />
    </div>
  );
}
