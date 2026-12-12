import type { Metadata } from "next";
import Link from "next/link";

import {
  getOwnedVenuesForCurrentUser,
  requireMerchant,
} from "@/features/auth/services/auth-service";
import { getNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = getNoIndexMetadata({
  title: "Mis comercios",
  description: "Área privada de gestión de tus comercios.",
});

export default async function MerchantPage() {
  await requireMerchant();
  const ownedVenues = await getOwnedVenuesForCurrentUser();

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col px-4 py-6 sm:px-6">
      <section className="app-shell-shadow flex flex-1 flex-col rounded-[2rem] border border-[color:var(--border)] bg-[color:var(--surface)] p-6">
        <div className="space-y-3">
          <h1 className="text-3xl font-semibold text-[color:var(--foreground)]">
            Mis comercios
          </h1>
        </div>

        <div className="mt-6 space-y-3">
          {ownedVenues.length > 0 ? (
            ownedVenues.map((venue) => (
              <div
                key={venue.id}
                className="rounded-[1.3rem] bg-[color:var(--surface-strong)] p-4"
              >
                <p className="text-sm font-semibold text-[color:var(--foreground)]">
                  {venue.name}
                </p>
                <p className="mt-1 text-xs text-[color:var(--muted)]">
                  {{ owner: "Propietario", manager: "Gestor", editor: "Editor" }[venue.membershipRole]}
                </p>
                {venue.membershipRole !== "editor" && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href={`/panel-comercio/${venue.id}/screen`}
                      className="inline-flex min-h-11 items-center rounded-xl bg-[color:var(--cta-primary-bg)] px-4 font-semibold text-[color:var(--cta-primary-text)]">
                      Gestionar Pickya Screen
                    </Link>
                    <Link href={`/panel-comercio/${venue.id}/card`}
                      className="inline-flex min-h-11 items-center rounded-xl border border-[color:var(--border)] px-4 font-semibold text-[color:var(--foreground)]">
                      Gestionar Pickya Card
                    </Link>
                  </div>
                )}
              </div>
            ))
          ) : (
            <div className="rounded-[1.3rem] border border-dashed border-[color:var(--border)] p-4">
              <p className="text-sm leading-6 text-[color:var(--muted)]">
                Tu cuenta todavía no tiene comercios asociados.
              </p>
            </div>
          )}
        </div>

        <Link
          href="/cuenta"
          className="mt-6 rounded-[1.1rem] bg-[color:var(--foreground)] px-4 py-3 text-center text-sm font-semibold text-white"
        >
          Volver a cuenta
        </Link>
      </section>
    </main>
  );
}
