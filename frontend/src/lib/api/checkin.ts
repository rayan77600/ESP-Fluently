import type { CheckinPass, CheckinResult } from "@/types";
import { MOCK_EVENT_DETAILS } from "@/lib/mocks/eventDetails";
import { getToken } from "@/lib/session";
import { ApiError, USE_MOCKS, apiFetch } from "./client";

/** GET /events/:id/checkin/qr — QR code du participant connecté (participation acceptée requise). */
export function getCheckinPass(eventId: string): Promise<CheckinPass> {
  if (USE_MOCKS) return mockGetCheckinPass(eventId);
  return apiFetch<CheckinPass>(`/events/${encodeURIComponent(eventId)}/checkin/qr`);
}

/** POST /events/:id/checkin — l'hôte valide la présence d'un participant à partir de son QR code. */
export function checkIn(eventId: string, qrToken: string): Promise<CheckinResult> {
  if (USE_MOCKS) return mockCheckIn(eventId, qrToken);
  return apiFetch<CheckinResult>(`/events/${encodeURIComponent(eventId)}/checkin`, {
    method: "POST",
    body: JSON.stringify({ qr_token: qrToken }),
  });
}

// Mode mock : jetons émis pendant la session et jetons déjà utilisés.
const PASS_VALIDITY_MS = 2 * 60 * 60 * 1000;
const mockPasses = new Map<string, { eventId: string; expiresAt: number }>();
const mockUsed = new Set<string>();

function delay() {
  return new Promise((resolve) => setTimeout(resolve, 300));
}

async function mockGetCheckinPass(eventId: string): Promise<CheckinPass> {
  await delay();
  if (!getToken()) throw new ApiError(401, "Connectez-vous pour afficher votre QR code.");
  const code = Math.random().toString(36).slice(2, 8).toUpperCase();
  const qrToken = `FLY-${eventId}-${code}`;
  const expiresAt = Date.now() + PASS_VALIDITY_MS;
  mockPasses.set(qrToken, { eventId, expiresAt });
  return { qrToken, expiresAt: new Date(expiresAt).toISOString() };
}

async function mockCheckIn(eventId: string, qrToken: string): Promise<CheckinResult> {
  await delay();
  const token = qrToken.trim().toUpperCase();
  const pass = mockPasses.get(token);
  // Les jetons "FLY-<event>-DEMO<n>" simulent des participants pour la démonstration.
  const demo = token.match(/^FLY-(\w+)-DEMO(\d)$/);
  if (!pass && !demo) throw new ApiError(400, "QR code invalide.");
  if ((pass?.eventId ?? demo?.[1]) !== eventId) {
    throw new ApiError(400, "Ce QR code correspond à un autre événement.");
  }
  if (pass && pass.expiresAt < Date.now()) throw new ApiError(400, "Ce QR code a expiré.");
  if (mockUsed.has(token)) throw new ApiError(409, "Ce participant est déjà enregistré.");
  mockUsed.add(token);

  const participants = MOCK_EVENT_DETAILS[eventId]?.participants ?? [];
  const participant = demo
    ? (participants[Number(demo[2]) % Math.max(participants.length, 1)] ?? { id: "demo", firstName: "Participant" })
    : { id: "me", firstName: "Vous" };
  return { participant, checkedInAt: new Date().toISOString() };
}
