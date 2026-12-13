import { redirect } from "next/navigation";

type VenueRedirectPageProps = {
  params: Promise<{
    citySlug: string;
    venueSlug: string;
  }>;
};

export default async function VenueRedirectPage(props: VenueRedirectPageProps) {
  const params = await props.params;
  redirect(`/zonas/${params.citySlug}/venues/${params.venueSlug}`);
}
