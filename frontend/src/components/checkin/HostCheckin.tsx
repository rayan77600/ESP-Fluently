"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import type { CheckinResult } from "@/types";
import { checkIn } from "@/lib/api/checkin";
import { ApiError } from "@/lib/api/client";
import { QrScannerView } from "./QrScannerView";

type Feedback =
  | { kind: "success"; name: string }
  | { kind: "error"; message: string };

/** Le scanner décode plusieurs fois par seconde : on ignore un même code pendant ce délai. */
export const RESCAN_DELAY_MS = 3000;

const timeFormatter = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

export function HostCheckin({ eventId }: { eventId: string }) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [arrivals, setArrivals] = useState<CheckinResult[]>([]);
  const [manualCode, setManualCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const busy = useRef(false);
  const lastScan = useRef<{ value: string; at: number } | null>(null);

  /** Renvoie true si le participant a été enregistré. */
  async function submit(rawValue: string): Promise<boolean> {
    const value = rawValue.trim();
    if (!value || busy.current) return false;
    const now = Date.now();
    if (lastScan.current?.value === value && now - lastScan.current.at < RESCAN_DELAY_MS) {
      return false;
    }
    lastScan.current = { value, at: now };

    busy.current = true;
    setSubmitting(true);
    try {
      const result = await checkIn(eventId, value);
      setArrivals((prev) => [result, ...prev]);
      setFeedback({ kind: "success", name: result.participant.firstName });
      navigator.vibrate?.(80);
      return true;
    } catch (error) {
      setFeedback({
        kind: "error",
        message: error instanceof ApiError ? error.message : "Check-in impossible. Réessayez.",
      });
      navigator.vibrate?.([60, 60, 60]);
      return false;
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Une saisie manuelle volontaire n'est pas un doublon de scan.
    lastScan.current = null;
    void submit(manualCode).then((ok) => {
      if (ok) setManualCode("");
    });
  }

  return (
    <div className="mx-auto grid max-w-3xl gap-6 md:grid-cols-2">
      <div className="space-y-4">
        <QrScannerView onScan={(value) => void submit(value)} />

        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <label htmlFor="manual-code" className="sr-only">
            Code du participant
          </label>
          <input
            id="manual-code"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Code (ex. FLY-12-AB34CD)"
            autoCapitalize="characters"
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
          />
          <button
            type="submit"
            disabled={submitting || !manualCode.trim()}
            className="shrink-0 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
          >
            Valider
          </button>
        </form>
      </div>

      <div className="space-y-4">
        <div aria-live="assertive">
          {feedback?.kind === "success" && (
            <p
              role="status"
              className="rounded-2xl bg-success/15 p-5 text-center text-lg font-semibold text-success"
            >
              ✓ {feedback.name} est enregistré·e
            </p>
          )}
          {feedback?.kind === "error" && (
            <p role="alert" className="rounded-2xl bg-danger/10 p-5 text-center font-semibold text-danger">
              ✕ {feedback.message}
            </p>
          )}
          {!feedback && (
            <p className="rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted">
              Scannez le QR code d&apos;un participant.
            </p>
          )}
        </div>

        <section className="rounded-2xl border border-border bg-surface p-5">
          <h2 className="mb-3 font-semibold">Arrivées ({arrivals.length})</h2>
          {arrivals.length === 0 ? (
            <p className="text-sm text-muted">Personne n&apos;est encore arrivé.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {arrivals.map((arrival) => (
                <li key={`${arrival.participant.id}-${arrival.checkedInAt}`} className="flex justify-between">
                  <span>{arrival.participant.firstName}</span>
                  <time dateTime={arrival.checkedInAt} className="text-muted">
                    {timeFormatter.format(new Date(arrival.checkedInAt))}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Link href={`/events/${eventId}`} className="inline-block text-sm font-medium text-brand hover:underline">
          ← Retour à l&apos;événement
        </Link>
      </div>
    </div>
  );
}
