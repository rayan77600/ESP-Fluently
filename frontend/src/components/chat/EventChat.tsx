"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { EventMessage, UserPreview } from "@/types";
import { createChatConnection, type ChatConnection, type ConnectionStatus } from "@/lib/chat";

type ChatMessage = EventMessage & { pending?: boolean };

/** Délai sans frappe après lequel on signale que l'utilisateur a arrêté d'écrire. */
export const TYPING_IDLE_MS = 2500;
/** Un indicateur « … écrit » sans nouvelle est retiré au bout de ce délai. */
export const TYPING_EXPIRY_MS = 5000;
export const MAX_MESSAGE_LENGTH = 1000;

const timeFormatter = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });

const STATUS_LABELS: Record<ConnectionStatus, string> = {
  connecting: "Connexion…",
  connected: "En ligne",
  disconnected: "Hors ligne — reconnexion en cours",
};

function upsert(messages: ChatMessage[], message: ChatMessage, replaceId?: string): ChatMessage[] {
  const withoutTemp = replaceId ? messages.filter((m) => m.id !== replaceId) : messages;
  if (withoutTemp.some((m) => m.id === message.id)) return withoutTemp;
  return [...withoutTemp, message];
}

/** Texte de l'indicateur de saisie, ex. « Tom et Inès écrivent… ». */
export function typingLabel(names: string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} écrit…`;
  if (names.length === 2) return `${names[0]} et ${names[1]} écrivent…`;
  return "Plusieurs personnes écrivent…";
}

export function EventChat({
  eventId,
  eventTitle,
  me,
  canChat,
  preview,
}: {
  eventId: string;
  eventTitle: string;
  /** Utilisateur connecté, null s'il ne l'est pas. */
  me: UserPreview | null;
  /** Hôte ou participant accepté. */
  canChat: boolean;
  /** Derniers messages affichés en lecture seule quand le chat n'est pas accessible. */
  preview: EventMessage[];
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(preview);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [typers, setTypers] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Monté uniquement côté client (après le chargement de l'événement) : pas de risque d'hydratation.
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | null>(
    () => (typeof Notification === "undefined" ? null : Notification.permission),
  );

  const connection = useRef<ChatConnection | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typingSent = useRef(false);
  const typingIdleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typerTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const unread = useRef(0);
  const baseTitle = useRef<string | null>(null);

  const active = canChat && me !== null;
  const myId = me?.id ?? null;

  function removeTyper(userId: string) {
    typerTimers.current.delete(userId);
    setTypers((prev) => {
      const next = { ...prev };
      delete next[userId];
      return next;
    });
  }

  function notify(message: EventMessage) {
    if (document.visibilityState === "visible") return;
    unread.current += 1;
    document.title = `(${unread.current}) ${baseTitle.current ?? document.title}`;
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(`${message.user.firstName} · ${eventTitle}`, {
        body: message.content,
        tag: `fluently-chat-${eventId}`,
      });
    }
  }

  // Connexion à la salle de l'événement.
  useEffect(() => {
    if (!active || !me) return;
    const chat = createChatConnection(me);
    connection.current = chat;
    const timers = typerTimers.current;

    const stopStatus = chat.onStatus(setStatus);
    const stopMessages = chat.onMessage((message) => {
      if (message.eventId !== eventId) return;
      setMessages((prev) => upsert(prev, message));
      if (message.user.id !== me.id) notify(message);
    });
    const stopTyping = chat.onTyping(({ eventId: target, user, typing }) => {
      if (target !== eventId || user.id === me.id) return;
      clearTimeout(timers.get(user.id));
      if (typing) {
        setTypers((prev) => ({ ...prev, [user.id]: user.firstName }));
        timers.set(
          user.id,
          setTimeout(() => removeTyper(user.id), TYPING_EXPIRY_MS),
        );
      } else {
        removeTyper(user.id);
      }
    });

    chat
      .join(eventId)
      .then((history) => setMessages(history))
      .catch((e: Error) => setError(e.message));

    return () => {
      stopStatus();
      stopMessages();
      stopTyping();
      timers.forEach(clearTimeout);
      timers.clear();
      chat.close();
      connection.current = null;
    };
    // `me` est recréé à chaque rendu du parent : seule son identité compte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, eventId, myId]);

  // Notifications : compteur dans l'onglet et notification système si l'onglet est en arrière-plan.
  useEffect(() => {
    baseTitle.current = document.title;
    function onVisible() {
      if (document.visibilityState === "visible") {
        unread.current = 0;
        if (baseTitle.current) document.title = baseTitle.current;
      }
    }
    document.addEventListener("visibilitychange", onVisible);
    const idleTimer = typingIdleTimer;
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      document.removeEventListener("visibilitychange", onVisible);
      if (baseTitle.current) document.title = baseTitle.current;
    };
  }, []);

  async function enableNotifications() {
    setNotificationPermission(await Notification.requestPermission());
  }

  // Défilement automatique vers le dernier message.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages]);

  function sendTyping(typing: boolean) {
    if (typingSent.current === typing) return;
    typingSent.current = typing;
    connection.current?.setTyping(eventId, typing);
  }

  function handleDraftChange(value: string) {
    setDraft(value);
    if (typingIdleTimer.current) clearTimeout(typingIdleTimer.current);
    if (!value.trim()) {
      sendTyping(false);
      return;
    }
    sendTyping(true);
    typingIdleTimer.current = setTimeout(() => sendTyping(false), TYPING_IDLE_MS);
  }

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const content = draft.trim();
    const chat = connection.current;
    if (!content || !chat || !me) return;

    setError(null);
    setDraft("");
    if (typingIdleTimer.current) clearTimeout(typingIdleTimer.current);
    sendTyping(false);

    // Affichage immédiat, remplacé par le message confirmé par le serveur.
    const tempId = `pending-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempId, content, createdAt: new Date().toISOString(), user: me, pending: true },
    ]);
    try {
      const saved = await chat.send(eventId, content);
      setMessages((prev) => upsert(prev, saved, tempId));
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(content);
      setError(e instanceof Error ? e.message : "Message non envoyé.");
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  const typing = typingLabel(Object.values(typers));

  return (
    <section className="rounded-2xl border border-border bg-surface p-5" aria-labelledby="chat-title">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="chat-title" className="text-lg font-semibold">
          Chat du groupe
        </h2>
        {active && (
          <span
            className={`flex items-center gap-1.5 text-xs ${status === "connected" ? "text-success" : "text-muted"}`}
          >
            <span
              aria-hidden
              className={`size-2 rounded-full ${status === "connected" ? "bg-success" : "bg-muted"}`}
            />
            {STATUS_LABELS[status]}
          </span>
        )}
      </div>

      {messages.length === 0 ? (
        <p className="text-sm text-muted">Aucun message pour le moment.</p>
      ) : (
        <ul ref={listRef} className="max-h-80 space-y-3 overflow-y-auto pr-1" aria-label="Messages">
          {messages.map((message) => {
            const mine = message.user.id === myId;
            return (
              <li
                key={message.id}
                className={`flex flex-col text-sm ${mine ? "items-end" : "items-start"} ${message.pending ? "opacity-60" : ""}`}
              >
                <span className="text-xs text-muted">
                  {mine ? "Vous" : message.user.firstName} ·{" "}
                  <time dateTime={message.createdAt}>
                    {timeFormatter.format(new Date(message.createdAt))}
                  </time>
                </span>
                <p
                  className={`mt-0.5 max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 ${
                    mine ? "bg-brand text-white" : "bg-brand-soft"
                  }`}
                >
                  {message.content}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {active ? (
        <>
          <p className="mt-2 h-4 text-xs text-muted" aria-live="polite">
            {typing}
          </p>
          <form onSubmit={send} className="mt-1 flex items-end gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Votre message
            </label>
            <textarea
              id="chat-input"
              rows={1}
              value={draft}
              maxLength={MAX_MESSAGE_LENGTH}
              onChange={(e) => handleDraftChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Écrire au groupe…"
              className="max-h-32 min-h-10 w-full resize-y rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/30"
            />
            <button
              type="submit"
              disabled={!draft.trim() || status !== "connected"}
              className="shrink-0 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
            >
              Envoyer
            </button>
          </form>
          {error && (
            <p role="alert" className="mt-2 text-sm text-danger">
              {error}
            </p>
          )}
          {notificationPermission === "default" && (
            <button
              type="button"
              onClick={enableNotifications}
              className="mt-3 text-xs font-medium text-brand hover:underline"
            >
              🔔 Être notifié des nouveaux messages
            </button>
          )}
        </>
      ) : (
        <p className="mt-3 text-xs text-muted">
          {me
            ? "Le chat est réservé à l'hôte et aux participants acceptés."
            : "Connectez-vous et rejoignez l'événement pour discuter avec le groupe."}
        </p>
      )}
    </section>
  );
}
