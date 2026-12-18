import type { EventMessage, UserPreview } from "@/types";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export interface TypingEvent {
  eventId: string;
  user: UserPreview;
  typing: boolean;
}

/**
 * Connexion au chat de groupe d'un événement. Deux implémentations :
 * Socket.io vers le backend, ou une salle simulée en mode mock.
 */
export interface ChatConnection {
  /** Rejoint la salle de l'événement et renvoie l'historique récent. */
  join(eventId: string): Promise<EventMessage[]>;
  send(eventId: string, content: string): Promise<EventMessage>;
  setTyping(eventId: string, typing: boolean): void;
  onMessage(listener: (message: EventMessage & { eventId: string }) => void): () => void;
  onTyping(listener: (event: TypingEvent) => void): () => void;
  onStatus(listener: (status: ConnectionStatus) => void): () => void;
  close(): void;
}
