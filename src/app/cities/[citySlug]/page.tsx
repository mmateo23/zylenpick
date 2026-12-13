import { redirect } from "next/navigation";

type CityRedirectPageProps = {
  params: Promise<{
    citySlug: string;
  }>;
};

export default async function CityRedirectPage(props: CityRedirectPageProps) {
  const params = await props.params;
  redirect(`/zonas/${params.citySlug}`);
}
