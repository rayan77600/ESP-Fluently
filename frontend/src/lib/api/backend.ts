// Formats renvoyés par le backend NestJS (entités TypeORM) et conversion vers les types du frontend.
// Les écrans ne dépendent que des types de "@/types" : si le backend évolue, seul ce fichier change.

import type {
  EventDetail,
  EventSummary,
  Language,
  Participation,
  ParticipationStatus,
  UserPreview,
} from "@/types";

export type BackendParticipationStatus = "pending" | "accepted" | "refused";

export interface BackendUser {
  id: number;
  firstName: string;
  lastName?: string;
  profilePicture?: string | null;
}

export interface BackendLanguage {
  id: number;
  name: string;
  code: string;
}

export interface BackendParticipation {
  id: number;
  status: BackendParticipationStatus;
  userId?: number;
  eventId?: number;
  joinedAt?: string;
  user?: BackendUser;
}

export interface BackendEvent {
  id: number;
  title: string;
  description: string | null;
  city: string;
  address: string | null;
  eventDate: string;
  maxParticipants: number;
  hostId?: number;
  host?: BackendUser;
  eventLanguages?: { language: BackendLanguage }[];
  participations?: BackendParticipation[];
}

export interface BackendAuthResponse {
  access_token: string;
  user: BackendUser;
}

const STATUS_MAP: Record<BackendParticipationStatus, ParticipationStatus> = {
  pending: "PENDING",
  accepted: "ACCEPTED",
  refused: "DECLINED",
};

export function toStatus(status: BackendParticipationStatus): ParticipationStatus {
  return STATUS_MAP[status];
}

export function toUserPreview(user: BackendUser): UserPreview {
  return {
    id: String(user.id),
    firstName: user.firstName,
    avatarUrl: user.profilePicture ?? null,
  };
}

function toLanguages(event: BackendEvent): Language[] {
  return (event.eventLanguages ?? []).map(({ language }) => ({
    code: language.code,
    name: language.name,
  }));
}

/** Le backend ne compte que les participations acceptées pour la capacité : on fait pareil. */
function acceptedParticipations(event: BackendEvent): BackendParticipation[] {
  return (event.participations ?? []).filter((p) => p.status === "accepted");
}

export function toEventSummary(event: BackendEvent): EventSummary {
  return {
    id: String(event.id),
    title: event.title,
    description: event.description ?? "",
    city: event.city,
    location: event.address ?? event.city,
    eventDate: event.eventDate,
    languages: toLanguages(event),
    maxParticipants: event.maxParticipants,
    participantsCount: acceptedParticipations(event).length,
    host: event.host
      ? toUserPreview(event.host)
      : { id: String(event.hostId ?? ""), firstName: "Hôte" },
  };
}

export function toEventDetail(event: BackendEvent, currentUserId: string | null): EventDetail {
  const mine = currentUserId
    ? (event.participations ?? []).find(
        (p) => String(p.userId ?? p.user?.id) === currentUserId,
      )
    : undefined;

  return {
    ...toEventSummary(event),
    participants: acceptedParticipations(event)
      .filter((p) => p.user)
      .map((p) => toUserPreview(p.user!)),
    // GET /events/:id ne charge pas encore les photos ni les messages.
    photos: [],
    recentMessages: [],
    myParticipation: mine ? { status: toStatus(mine.status) } : null,
  };
}

export function toParticipation(participation: BackendParticipation): Participation {
  return {
    id: String(participation.id),
    eventId: String(participation.eventId ?? ""),
    status: toStatus(participation.status),
    joinedAt: participation.joinedAt ?? new Date().toISOString(),
  };
}
