import React from "react";
import { getServerSession } from "next-auth";
import { redirect, notFound } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { isPeopleModuleEnabled } from "@/lib/people/config";
import { canPeople } from "@/lib/people/auth";
import { Providers } from "@/app/providers";
import { AppShell } from "@/components/layout/AppShell";
import { PeopleSubNav } from "@/components/people/PeopleSubNav";

export const dynamic = "force-dynamic";

export default async function PeopleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isPeopleModuleEnabled()) {
    notFound();
  }

  const session = await getServerSession(authOptions);
  if (!session?.user) {
    redirect("/login");
  }

  const user = session.user as { id?: string; role?: string };
  if (!canPeople(user, "people.view")) {
    return (
      <Providers>
        <AppShell>
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900">
            <h2 className="text-lg font-semibold">403 — Access Restricted</h2>
            <p className="text-sm mt-1">
              The People &amp; Learning module is restricted to SUPER_ADMIN users only.
            </p>
          </div>
        </AppShell>
      </Providers>
    );
  }

  return (
    <Providers>
      <AppShell>
        <PeopleSubNav />
        {children}
      </AppShell>
    </Providers>
  );
}
