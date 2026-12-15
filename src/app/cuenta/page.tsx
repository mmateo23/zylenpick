import type { Metadata } from "next";
import Link from "next/link";

import { SignOutButton } from "@/features/auth/components/sign-out-button";
import {
  getCurrentProfile,
  getOwnedVenuesForCurrentUser,
  requireUser,
} from "@/features/auth/services/auth-service";
import { getNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = getNoIndexMetadata({
  title: "Tu cuenta",
  description: "Tu perfil, tus comercios y el acceso a sus herramientas.",
});

export default async function AccountPage() {
  await requireUser();

  const [profile, ownedVenues] = await Promise.all([
    getCurrentProfile(),
    getOwnedVenuesForCurrentUser().catch(() => null),
  ]);
  const isMerchant = profile?.role === "merchant";
  return (
    <main className="mx-auto w-full max-w-md px-4 pb-20 pt-6 text-[color:var(--foreground)] sm:px-6">
      <section className="app-shell-shadow rounded-[2rem] border border-[color:var(--border)] bg-[color:var(--surface)] p-5 sm:p-6">
        <div className="space-y-3">
          <h1 className="break-words text-3xl font-semibold">
            {profile?.fullName || "Tu perfil"}
          </h1>
          {profile?.email && (
            <p className="break-words text-sm leading-6 text-[color:var(--muted-strong)]">{profile.email}</p>
          )}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <div className="rounded-[1.3rem] bg-[color:var(--surface-strong)] p-4">
            <p className="text-sm text-[color:var(--muted-strong)]">Tipo de cuenta</p>
            <p className="mt-1 text-lg font-semibold">
              {profile ? (isMerchant ? "Comercio" : "Cliente") : "Sin confirmar"}
            </p>
          </div>

          <div className="rounded-[1.3rem] bg-[color:var(--surface-strong)] p-4">
            <p className="text-sm text-[color:var(--muted-strong)]">Comercios asociados</p>
            <p className="mt-1 text-lg font-semibold">{ownedVenues?.length ?? "—"}</p>
          </div>
        </div>

        {isMerchant && (
          <Link href="/panel-comercio" className="mt-6 flex min-h-12 items-center justify-center rounded-xl bg-[color:var(--cta-primary-bg)] px-4 font-semibold text-[color:var(--cta-primary-text)]">
            Abrir mi panel comercial
          </Link>
        )}
        {!ownedVenues && <p role="alert">No se han podido consultar tus comercios.</p>}
        {ownedVenues && ownedVenues.length > 0 && (
          <section aria-labelledby="account-venues-title" className="mt-5">
            <h2 id="account-venues-title" className="text-sm font-semibold">Tus comercios</h2>
            <ul className="mt-2 space-y-2">
              {ownedVenues.map(({ id, name, membershipRole }) => (
                <li key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[color:var(--surface-strong)] px-3 py-2 text-sm">
                  <span className="font-semibold">{name}</span>
                  <span className="text-[color:var(--muted-strong)]">
                    {{ owner: "Propietario", manager: "Gestor", editor: "Editor" }[membershipRole]}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-5 flex flex-wrap gap-3 [&>*]:flex-1">
          <Link
            href="/"
            className="rounded-[1.1rem] border border-[color:var(--border)] bg-[color:var(--surface-strong)] px-4 py-3 text-center text-sm font-semibold"
          >
            Volver a Pickyalo
          </Link>
          <SignOutButton />
        </div>
      </section>
    </main>
  );
}
