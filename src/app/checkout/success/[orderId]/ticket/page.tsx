import type { Metadata } from "next";
import { PrintableOrderTicket } from "@/features/orders/components/printable-order-ticket";
import { getNoIndexMetadata } from "@/lib/seo";

type PrintableTicketPageProps = {
  params: Promise<{
    orderId: string;
  }>;
};

export const metadata: Metadata = getNoIndexMetadata({
  title: "Ticket de pedido",
  description: "Vista privada e imprimible del ticket del pedido.",
});

export default async function PrintableTicketPage(props: PrintableTicketPageProps) {
  const params = await props.params;
  return <PrintableOrderTicket orderId={params.orderId} />;
}
