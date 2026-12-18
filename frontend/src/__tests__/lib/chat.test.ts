import { createMockChat, MOCK_REPLY_DELAY_MS, resetMockRooms } from "@/lib/chat/mockChat";
import {
  ACK_TIMEOUT_MS,
  createSocketChat,
  socketOrigin,
  toEventMessage,
  type BackendMessage,
} from "@/lib/chat/socketChat";
import { MOCK_EVENT_DETAILS } from "@/lib/mocks/eventDetails";
import { setToken, clearToken } from "@/lib/session";

// Faux client Socket.io : enregistre les émissions et permet de déclencher des événements serveur.
type Handler = (...args: unknown[]) => void;
const fakeSocket = {
  connected: false,
  handlers: new Map<string, Set<Handler>>(),
  managerHandlers: new Map<string, Set<Handler>>(),
  emitted: [] as { event: string; payload: unknown; ack?: (err: Error | null, res: unknown) => void }[],
  timeoutMs: 0,
  on(event: string, h: Handler) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(h);
  },
  off(event: string, h: Handler) {
    this.handlers.get(event)?.delete(h);
  },
  fire(event: string, ...args: unknown[]) {
    this.handlers.get(event)?.forEach((h) => h(...args));
  },
  timeout(ms: number) {
    this.timeoutMs = ms;
    return this;
  },
  emit(event: string, payload: unknown, ack?: (err: Error | null, res: unknown) => void) {
    this.emitted.push({ event, payload, ack });
  },
  disconnect: jest.fn(),
  io: {
    on(event: string, h: Handler) {
      if (!fakeSocket.managerHandlers.has(event)) fakeSocket.managerHandlers.set(event, new Set());
      fakeSocket.managerHandlers.get(event)!.add(h);
    },
    off(event: string, h: Handler) {
      fakeSocket.managerHandlers.get(event)?.delete(h);
    },
  },
};
const ioMock = jest.fn<typeof fakeSocket, unknown[]>(() => fakeSocket);
jest.mock("socket.io-client", () => ({ io: (...args: unknown[]) => ioMock(...args) }));

const backendMessage: BackendMessage = {
  id: 12,
  eventId: 7,
  content: "Salut !",
  sentAt: "2027-01-15T18:00:00.000Z",
  author: { id: 4, firstName: "Inès", profilePicture: null },
};

describe("Socket.io : conversion et adresse", () => {
  it("convertit un message du backend", () => {
    expect(toEventMessage(backendMessage)).toEqual({
      id: "12",
      eventId: "7",
      content: "Salut !",
      createdAt: "2027-01-15T18:00:00.000Z",
      user: { id: "4", firstName: "Inès", avatarUrl: null },
    });
  });

  it("retire le préfixe /api pour joindre la gateway", () => {
    expect(socketOrigin("http://localhost:3000/api")).toBe("http://localhost:3000");
    expect(socketOrigin("http://localhost:3000/api/")).toBe("http://localhost:3000");
    expect(socketOrigin("")).toBe("");
  });
});

describe("createSocketChat", () => {
  beforeEach(() => {
    fakeSocket.handlers.clear();
    fakeSocket.managerHandlers.clear();
    fakeSocket.emitted = [];
    fakeSocket.connected = false;
    fakeSocket.disconnect.mockReset();
    ioMock.mockClear();
  });
  afterEach(() => clearToken());

  it("se connecte au namespace /chat avec le JWT et repli en polling", () => {
    setToken("jwt");
    createSocketChat();
    const [url, options] = ioMock.mock.calls[0] as [string, { auth: (cb: (v: unknown) => void) => void; transports: string[] }];
    expect(url).toBe("/chat");
    expect(options.transports).toEqual(["websocket", "polling"]);
    const auth = jest.fn();
    options.auth(auth);
    expect(auth).toHaveBeenCalledWith({ token: "jwt" });
  });

  it("rejoint la salle et renvoie l'historique converti", async () => {
    const chat = createSocketChat();
    const history = chat.join("7");
    const call = fakeSocket.emitted[0];
    expect(call.event).toBe("chat:join");
    expect(call.payload).toEqual({ eventId: 7 });
    expect(fakeSocket.timeoutMs).toBe(ACK_TIMEOUT_MS);
    call.ack!(null, { ok: true, data: [backendMessage] });
    await expect(history).resolves.toEqual([toEventMessage(backendMessage)]);
  });

  it("envoie un message et relaie les erreurs du serveur ou l'absence de réponse", async () => {
    const chat = createSocketChat();
    const sent = chat.send("7", "Salut !");
    expect(fakeSocket.emitted[0]).toMatchObject({ event: "chat:message", payload: { eventId: 7, content: "Salut !" } });
    fakeSocket.emitted[0].ack!(null, { ok: true, data: backendMessage });
    await expect(sent).resolves.toMatchObject({ id: "12" });

    const refused = chat.send("7", "x");
    fakeSocket.emitted[1].ack!(null, { ok: false, error: "Vous ne participez pas à cet événement." });
    await expect(refused).rejects.toThrow("ne participez pas");

    const timedOut = chat.join("7");
    fakeSocket.emitted[2].ack!(new Error("timeout"), undefined);
    await expect(timedOut).rejects.toThrow("ne répond pas");
  });

  it("émet l'état de saisie et relaie messages et saisie entrants", () => {
    const chat = createSocketChat();
    chat.setTyping("7", true);
    expect(fakeSocket.emitted[0]).toMatchObject({ event: "chat:typing", payload: { eventId: 7, typing: true } });

    const onMessage = jest.fn();
    const onTyping = jest.fn();
    const stopMessage = chat.onMessage(onMessage);
    const stopTyping = chat.onTyping(onTyping);
    fakeSocket.fire("chat:message", backendMessage);
    fakeSocket.fire("chat:typing", { eventId: 7, user: { id: 4, firstName: "Inès" }, typing: true });
    expect(onMessage).toHaveBeenCalledWith(toEventMessage(backendMessage));
    expect(onTyping).toHaveBeenCalledWith({
      eventId: "7",
      user: { id: "4", firstName: "Inès", avatarUrl: null },
      typing: true,
    });

    stopMessage();
    stopTyping();
    fakeSocket.fire("chat:message", backendMessage);
    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it("suit l'état de la connexion et se déconnecte à la fermeture", () => {
    const chat = createSocketChat();
    const statuses: string[] = [];
    const stop = chat.onStatus((s) => statuses.push(s));
    fakeSocket.fire("connect");
    fakeSocket.fire("disconnect");
    fakeSocket.managerHandlers.get("reconnect_attempt")!.forEach((h) => h());
    fakeSocket.fire("connect_error");
    expect(statuses).toEqual(["connecting", "connected", "disconnected", "connecting", "disconnected"]);

    stop();
    fakeSocket.fire("connect");
    expect(statuses).toHaveLength(5);

    fakeSocket.connected = true;
    chat.onStatus((s) => statuses.push(s));
    expect(statuses.at(-1)).toBe("connected");

    chat.close();
    expect(fakeSocket.disconnect).toHaveBeenCalled();
  });
});

describe("createMockChat", () => {
  const me = { id: "me", firstName: "Vous" };

  beforeEach(() => {
    resetMockRooms();
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  it("renvoie l'historique de l'événement et est connecté d'emblée", async () => {
    const chat = createMockChat(me);
    await expect(chat.join("1")).resolves.toHaveLength(MOCK_EVENT_DETAILS["1"].recentMessages.length);
    const onStatus = jest.fn();
    chat.onStatus(onStatus);
    expect(onStatus).toHaveBeenCalledWith("connected");
    chat.setTyping("1", true); // sans effet
  });

  it("simule la saisie puis la réponse d'un participant", async () => {
    const chat = createMockChat(me);
    const onMessage = jest.fn();
    const onTyping = jest.fn();
    chat.onMessage(onMessage);
    chat.onTyping(onTyping);

    const sent = await chat.send("1", "Bonjour !");
    expect(sent).toMatchObject({ content: "Bonjour !", user: me, eventId: "1" });

    jest.advanceTimersByTime(300);
    expect(onTyping).toHaveBeenLastCalledWith(expect.objectContaining({ typing: true }));
    jest.advanceTimersByTime(MOCK_REPLY_DELAY_MS);
    expect(onTyping).toHaveBeenLastCalledWith(expect.objectContaining({ typing: false }));
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ eventId: "1" }));

    // L'historique est partagé : une nouvelle connexion voit les deux messages.
    await expect(createMockChat(me).join("1")).resolves.toHaveLength(
      MOCK_EVENT_DETAILS["1"].recentMessages.length + 2,
    );
  });

  it("ne répond pas dans une salle sans participant et arrête tout à la fermeture", async () => {
    const chat = createMockChat(me);
    const onMessage = jest.fn();
    const stop = chat.onMessage(onMessage);
    await chat.send("inconnu", "Il y a quelqu'un ?");
    jest.advanceTimersByTime(5000);
    expect(onMessage).not.toHaveBeenCalled();

    await chat.send("1", "Bonjour");
    chat.close();
    jest.advanceTimersByTime(5000);
    expect(onMessage).not.toHaveBeenCalled();
    stop();
    chat.onTyping(jest.fn())();
  });
});

describe("createChatConnection", () => {
  it("utilise la salle simulée sans URL d'API", async () => {
    ioMock.mockClear();
    const { createChatConnection } = await import("@/lib/chat");
    const chat = createChatConnection({ id: "me", firstName: "Vous" });
    await expect(chat.join("1")).resolves.toEqual(expect.any(Array));
    expect(ioMock).not.toHaveBeenCalled();
    chat.close();
  });
});
