import type { Metadata } from "next";
import { OfferView } from "@/components/OfferView";

export const metadata: Metadata = { title: "Your offer" };

export default async function OfferPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OfferView id={id} />;
}
