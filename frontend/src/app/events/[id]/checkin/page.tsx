import type { Metadata } from "next";
import { Suspense } from "react";
import { HostCheckin } from "@/components/checkin/HostCheckin";

export const metadata: Metadata = {
  title: "Check-in des participants",
};

export default function CheckinPage({ params }: PageProps<"/events/[id]/checkin">) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="mb-1 text-2xl font-bold">Check-in des participants</h1>
      <p className="mb-6 text-muted">Scannez les QR codes à l&apos;arrivée pour confirmer les présences.</p>
      <Suspense>{params.then(({ id }) => <HostCheckin eventId={id} />)}</Suspense>
    </div>
  );
}
