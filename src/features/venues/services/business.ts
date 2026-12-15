import "server-only";
import { getCurrentProfile, getOwnedVenuesForCurrentUser } from "@/features/auth/services/auth-service";
import { selectBusiness } from "../commercial";

export async function businessAccess(id?: string) {
  try {
    const profile = await getCurrentProfile();
    if (!profile) return { state: "access" } as const;
    if (profile.role !== "merchant") return { state: "denied" } as const;
    const selection = selectBusiness(await getOwnedVenuesForCurrentUser(), id);
    if (selection.state !== "ready") return selection;
    return { ...selection, actor: profile.id };
  } catch {
    return { state: "error" } as const;
  }
}
