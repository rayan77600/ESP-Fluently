import type { EventMessage, UserPreview } from "@/types";
import { MOCK_EVENT_DETAILS } from "@/lib/mocks/eventDetails";
import type { ChatConnection, ConnectionStatus, TypingEvent } from "./types";

type Listener<T> = (value: T) => void;

const REPLIES = [
  "Super, à tout à l'heure !",
  "Bonne idée 😊",
  "Je ramène des cartes pour un petit jeu.",
  "Quelqu'un connaît bien le quartier ?",
];

export const MOCK_REPLY_DELAY_MS = 1500;

// Historique partagé entre les connexions de la session (comme une vraie salle).
const rooms = new Map<string, (EventMessage & { eventId: string })[]>();

function room(eventId: string) {
  if (!rooms.has(eventId)) {
    const history = MOCK_EVENT_DETAILS[eventId]?.recentMessages ?? [];
    rooms.set(eventId, history.map((m) => ({ ...m, eventId })));
  }
  return rooms.get(eventId)!;
}

/**
 * Salle de chat simulée : après chaque message de l'utilisateur, un participant
 * « écrit » puis répond, pour exercer l'indicateur de saisie et les notifications.
 */
export function createMockChat(me: UserPreview): ChatConnection {
  const messageListeners = new Set<Listener<EventMessage & { eventId: string }>>();
  const typingListeners = new Set<Listener<TypingEvent>>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let counter = 0;

  function later(fn: () => void, ms: number) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      fn();
    }, ms);
    timers.add(timer);
  }

  function post(eventId: string, user: UserPreview, content: string) {
    const message = {
      id: `mock-${Date.now()}-${counter++}`,
      eventId,
      content,
      createdAt: new Date().toISOString(),
      user,
    };
    room(eventId).push(message);
    return message;
  }

  function simulateReply(eventId: string) {
    const someone = MOCK_EVENT_DETAILS[eventId]?.participants[0];
    if (!someone) return;
    typingListeners.forEach((l) => l({ eventId, user: someone, typing: true }));
    later(() => {
      typingListeners.forEach((l) => l({ eventId, user: someone, typing: false }));
      const reply = post(eventId, someone, REPLIES[counter % REPLIES.length]);
      messageListeners.forEach((l) => l(reply));
    }, MOCK_REPLY_DELAY_MS);
  }

  return {
    async join(eventId) {
      return [...room(eventId)];
    },
    async send(eventId, content) {
      const message = post(eventId, me, content);
      later(() => simulateReply(eventId), 300);
      return message;
    },
    setTyping() {
      // Personne d'autre n'écoute en mode mock.
    },
    onMessage(listener) {
      messageListeners.add(listener);
      return () => void messageListeners.delete(listener);
    },
    onTyping(listener) {
      typingListeners.add(listener);
      return () => void typingListeners.delete(listener);
    },
    onStatus(listener: Listener<ConnectionStatus>) {
      listener("connected");
      return () => {};
    },
    close() {
      timers.forEach(clearTimeout);
      timers.clear();
      messageListeners.clear();
      typingListeners.clear();
    },
  };
}

/** Réinitialise les salles (tests). */
export function resetMockRooms() {
  rooms.clear();
}
