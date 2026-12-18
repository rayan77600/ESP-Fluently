"use client";

import { useEffect, useRef, useState } from "react";

type CameraState = "starting" | "scanning" | "unavailable";

/**
 * Flux caméra qui décode les QR codes en continu (librairie qr-scanner, chargée
 * uniquement dans le navigateur). En cas de refus ou d'absence de caméra, l'écran
 * parent garde la saisie manuelle du code.
 */
export function QrScannerView({ onScan }: { onScan: (value: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onScanRef = useRef(onScan);
  const [camera, setCamera] = useState<CameraState>("starting");

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    let scanner: { start(): Promise<void>; destroy(): void } | null = null;
    let cancelled = false;

    (async () => {
      const { default: QrScanner } = await import("qr-scanner");
      if (cancelled || !videoRef.current) return;
      if (!(await QrScanner.hasCamera())) {
        if (!cancelled) setCamera("unavailable");
        return;
      }
      scanner = new QrScanner(videoRef.current, (result) => onScanRef.current(result.data), {
        preferredCamera: "environment",
        maxScansPerSecond: 5,
        highlightScanRegion: true,
        returnDetailedScanResult: true,
      });
      try {
        await scanner.start();
        if (!cancelled) setCamera("scanning");
      } catch {
        // Permission refusée ou caméra occupée.
        if (!cancelled) setCamera("unavailable");
      }
    })().catch(() => {
      if (!cancelled) setCamera("unavailable");
    });

    return () => {
      cancelled = true;
      scanner?.destroy();
    };
  }, []);

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-black">
      <video
        ref={videoRef}
        muted
        playsInline
        aria-label="Aperçu de la caméra"
        className={`aspect-square w-full object-cover ${camera === "unavailable" ? "hidden" : ""}`}
      />
      {camera === "starting" && (
        <p className="bg-surface p-4 text-center text-sm text-muted">Activation de la caméra…</p>
      )}
      {camera === "unavailable" && (
        <p className="bg-surface p-6 text-center text-sm text-muted">
          Caméra indisponible ou accès refusé. Saisissez le code affiché sous le QR du participant.
        </p>
      )}
    </div>
  );
}
