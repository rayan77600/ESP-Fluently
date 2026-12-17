import type {
  EventDetail,
  EventFilters,
  EventSummary,
  Paginated,
  Participation,
} from "@/types";
import { MOCK_EVENTS } from "@/lib/mocks/events";
import { MOCK_EVENT_DETAILS } from "@/lib/mocks/eventDetails";
import { getCurrentUserId, getToken } from "@/lib/session";
import {
  toEventDetail,
  toEventSummary,
  toParticipation,
  type BackendEvent,
  type BackendParticipation,
} from "./backend";
import { ApiError, USE_MOCKS, apiFetch, buildQuery } from "./client";

export const DEFAULT_PAGE_SIZE = 12;

/**
 * GET /events — liste filtrée et paginée.
 * Le backend ne filtre aujourd'hui que par ville et renvoie tout sans pagination :
 * les autres filtres et la pagination sont appliqués ici en attendant BACK-05 complet.
 */
export async function getEvents(
  filters: EventFilters = {},
  init?: RequestInit,
): Promise<Paginated<EventSummary>> {
  const page = filters.page ?? 1;
  const limit = filters.limit ?? DEFAULT_PAGE_SIZE;

  if (USE_MOCKS) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return paginate(filterEvents(MOCK_EVENTS, filters), page, limit);
  }

  const events = await apiFetch<BackendEvent[]>(
    `/events${buildQuery({ city: filters.city?.trim() })}`,
    init,
  );
  return paginate(filterEvents(events.map(toEventSummary), filters), page, limit);
}

function paginate<T>(items: T[], page: number, limit: number): Paginated<T> {
  const start = (page - 1) * limit;
  return { data: items.slice(start, start + limit), total: items.length, page, limit };
}

/** Reproduit côté client le filtrage attendu du backend. */
export function filterEvents(events: EventSummary[], filters: EventFilters): EventSummary[] {
  const city = filters.city?.trim().toLowerCase();
  return events
    .filter((e) => !city || e.city.toLowerCase().includes(city))
    .filter((e) => !filters.language || e.languages.some((l) => l.code === filters.language))
    .filter((e) => !filters.type || e.type === filters.type)
    .filter((e) => !filters.date || toLocalDate(e.eventDate) === filters.date)
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
}

function toLocalDate(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** GET /events/:id — détail complet d'un événement. */
export async function getEvent(id: string, init?: RequestInit): Promise<EventDetail> {
  if (USE_MOCKS) return mockGetEvent(id);
  const event = await apiFetch<BackendEvent>(`/events/${encodeURIComponent(id)}`, init);
  return toEventDetail(event, getCurrentUserId());
}

/** POST /participations/events/:id/join — demande de participation, en attente de l'hôte. */
export async function joinEvent(id: string): Promise<Participation> {
  if (USE_MOCKS) return mockJoinEvent(id);
  const participation = await apiFetch<BackendParticipation>(
    `/participations/events/${encodeURIComponent(id)}/join`,
    { method: "POST" },
  );
  return toParticipation(participation);
}

// Participations créées pendant la session en mode mock.
const mockJoined = new Set<string>();

async function mockGetEvent(id: string): Promise<EventDetail> {
  await new Promise((resolve) => setTimeout(resolve, 300));
  const event = MOCK_EVENT_DETAILS[id];
  if (!event) throw new ApiError(404, "Cet événement n'existe pas ou a été supprimé.");
  if (!mockJoined.has(id)) return event;
  return { ...event, myParticipation: { status: "PENDING" } };
}

async function mockJoinEvent(id: string): Promise<Participation> {
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (!getToken()) throw new ApiError(401, "Connectez-vous pour rejoindre cet événement.");
  const event = MOCK_EVENT_DETAILS[id];
  if (!event) throw new ApiError(404, "Cet événement n'existe pas ou a été supprimé.");
  // Mêmes codes que le backend : 409 si déjà inscrit, 403 si complet.
  if (mockJoined.has(id)) {
    throw new ApiError(409, "Vous avez déjà demandé à participer à cet événement.");
  }
  if (event.participantsCount >= event.maxParticipants) {
    throw new ApiError(403, "L'événement est complet.");
  }
  mockJoined.add(id);
  return { id: `p-${id}`, eventId: id, status: "PENDING", joinedAt: new Date().toISOString() };
}
