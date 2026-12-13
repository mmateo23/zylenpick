import type { Metadata } from "next";
import { SiteShell } from "@/components/layout/site-shell";
import { getSiteDesignConfig } from "@/features/design/services/site-design-service";
import { OrderTicketScreen } from "@/features/orders/components/order-ticket-screen";
import { getNoIndexMetadata } from "@/lib/seo";

type OrderSuccessPageProps = {
  params: Promise<{
    orderId: string;
  }>;
};

export const metadata: Metadata = getNoIndexMetadata({
  title: "Pedido confirmado",
  description: "Pantalla privada de confirmación del pedido.",
});

export default async function OrderSuccessPage(props: OrderSuccessPageProps) {
  const params = await props.params;
  const design = await getSiteDesignConfig();

  return (
    <SiteShell>
      <OrderTicketScreen orderId={params.orderId} design={design} />
    </SiteShell>
  );
}
