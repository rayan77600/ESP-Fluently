import { io, type Socket } from "socket.io-client";
import type { EventMessage } from "@/types";
import { API_URL } from "@/lib/api/client";
import { toUserPreview, type BackendUser } from "@/lib/api/backend";
import { getToken } from "@/lib/session";
import type { ChatConnection, TypingEvent } from "./types";

/** Message tel que diffusé par la gateway (entité Message du backend). */
export interface BackendMessage {
  id: number;
  eventId: number;
  content: string;
  sentAt: string;
  author: BackendUser;
}

type Ack<T> = { ok: true; data: T } | { ok: false; error: string };

export const ACK_TIMEOUT_MS = 8000;

export function toEventMessage(message: BackendMessage): EventMessage & { eventId: string } {
  return {
    id: String(message.id),
    eventId: String(message.eventId),
    content: message.content,
    createdAt: message.sentAt,
    user: toUserPreview(message.author),
  };
}

/** La gateway Socket.io est servie à la racine du backend, hors préfixe /api. */
export function socketOrigin(apiUrl: string): string {
  return apiUrl.replace(/\/api\/?$/, "");
}

/**
 * Contrat attendu côté backend (namespace /chat, JWT dans le handshake `auth.token`) :
 *  - client → serveur, avec accusé de réception { ok, data | error } :
 *      chat:join { eventId } → BackendMessage[]   chat:message { eventId, content } → BackendMessage
 *  - client → serveur : chat:typing { eventId, typing }
 *  - serveur → salle de l'événement : chat:message BackendMessage, chat:typing { eventId, user, typing }
 */
export function createSocketChat(): ChatConnection {
  const socket: Socket = io(`${socketOrigin(API_URL)}/chat`, {
    auth: (cb) => cb({ token: getToken() }),
    // Repli en long polling si le WebSocket est bloqué (risque R04 du cahier des charges).
    transports: ["websocket", "polling"],
  });

  function emit<T>(event: string, payload: object): Promise<T> {
    return new Promise((resolve, reject) => {
      socket.timeout(ACK_TIMEOUT_MS).emit(event, payload, (err: Error | null, ack: Ack<T>) => {
        if (err) reject(new Error("Le serveur de chat ne répond pas."));
        else if (!ack.ok) reject(new Error(ack.error));
        else resolve(ack.data);
      });
    });
  }

  return {
    async join(eventId) {
      const history = await emit<BackendMessage[]>("chat:join", { eventId: Number(eventId) });
      return history.map(toEventMessage);
    },
    async send(eventId, content) {
      return toEventMessage(
        await emit<BackendMessage>("chat:message", { eventId: Number(eventId), content }),
      );
    },
    setTyping(eventId, typing) {
      socket.emit("chat:typing", { eventId: Number(eventId), typing });
    },
    onMessage(listener) {
      const handler = (message: BackendMessage) => listener(toEventMessage(message));
      socket.on("chat:message", handler);
      return () => void socket.off("chat:message", handler);
    },
    onTyping(listener) {
      const handler = (event: { eventId: number; user: BackendUser; typing: boolean }) =>
        listener({
          eventId: String(event.eventId),
          user: toUserPreview(event.user),
          typing: event.typing,
        } satisfies TypingEvent);
      socket.on("chat:typing", handler);
      return () => void socket.off("chat:typing", handler);
    },
    onStatus(listener) {
      const connected = () => listener("connected");
      const disconnected = () => listener("disconnected");
      const connecting = () => listener("connecting");
      listener(socket.connected ? "connected" : "connecting");
      socket.on("connect", connected);
      socket.on("disconnect", disconnected);
      socket.on("connect_error", disconnected);
      socket.io.on("reconnect_attempt", connecting);
      return () => {
        socket.off("connect", connected);
        socket.off("disconnect", disconnected);
        socket.off("connect_error", disconnected);
        socket.io.off("reconnect_attempt", connecting);
      };
    },
    close() {
      socket.disconnect();
    },
  };
}
