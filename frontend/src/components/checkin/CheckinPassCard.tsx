"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import type { CheckinPass } from "@/types";
import { getCheckinPass } from "@/lib/api/checkin";
import { ApiError } from "@/lib/api/client";

const timeFormatter = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** QR code à présenter à l'hôte à l'arrivée (participant accepté). */
export function CheckinPassCard({ eventId }: { eventId: string }) {
  const [pass, setPass] = useState<CheckinPass | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function showPass() {
    setLoading(true);
    setError(null);
    try {
      setPass(await getCheckinPass(eventId));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Impossible d'afficher votre QR code.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-surface p-5">
      <p className="mb-1 font-semibold">Check-in</p>
      {pass ? (
        <div className="text-center">
          <p className="mb-3 text-sm text-muted">Présentez ce QR code à l&apos;hôte à votre arrivée.</p>
          <div className="inline-block rounded-xl bg-white p-3">
            <QRCodeSVG value={pass.qrToken} size={200} level="M" title="QR code de check-in" />
          </div>
          <p className="mt-2 font-mono text-sm tracking-wider" aria-label="Code de secours">
            {pass.qrToken}
          </p>
          <p className="mt-1 text-xs text-muted">
            Valable jusqu&apos;à {timeFormatter.format(new Date(pass.expiresAt))}
          </p>
        </div>
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">
            Le jour J, affichez votre QR code pour confirmer votre présence.
          </p>
          <button
            type="button"
            onClick={showPass}
            disabled={loading}
            className="w-full rounded-lg border border-brand px-4 py-2 font-semibold text-brand hover:bg-brand-soft disabled:opacity-60"
          >
            {loading ? "Chargement…" : "Afficher mon QR code"}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
