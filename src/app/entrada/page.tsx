import type { Metadata } from "next";
import { SecretEntrance } from "./secret-entrance";
import { safeAccessDestination } from "@/lib/site-access";

export const metadata: Metadata = {
  title: "La entrada secreta",
  robots: { index: false, follow: false },
};
export default async function EntrancePage(props: { searchParams: Promise<{ next?: string }> }) {
  const searchParams = await props.searchParams;
  return <SecretEntrance destination={safeAccessDestination(searchParams.next)} />;
}
