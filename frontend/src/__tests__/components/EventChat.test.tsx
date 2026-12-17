import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  EventChat,
  TYPING_EXPIRY_MS,
  TYPING_IDLE_MS,
  typingLabel,
} from "@/components/chat/EventChat";
import { createChatConnection, type ChatConnection, type ConnectionStatus, type TypingEvent } from "@/lib/chat";
import type { EventMessage } from "@/types";

jest.mock("@/lib/chat", () => ({ createChatConnection: jest.fn() }));

const me = { id: "me", firstName: "Vous" };
const tom = { id: "u1", firstName: "Tom" };
const ines = { id: "u2", firstName: "Inès" };

function message(id: string, user = tom, content = `Message ${id}`): EventMessage & { eventId: string } {
  return { id, eventId: "1", content, createdAt: "2027-01-15T18:00:00.000Z", user };
}

/** Connexion pilotable depuis le test. */
function fakeConnection(history: EventMessage[] = []) {
  const listeners = {
    message: new Set<(m: EventMessage & { eventId: string }) => void>(),
    typing: new Set<(t: TypingEvent) => void>(),
    status: new Set<(s: ConnectionStatus) => void>(),
  };
  const connection = {
    join: jest.fn().mockResolvedValue(history),
    send: jest.fn(),
    setTyping: jest.fn(),
    onMessage: jest.fn((l) => (listeners.message.add(l), () => listeners.message.delete(l))),
    onTyping: jest.fn((l) => (listeners.typing.add(l), () => listeners.typing.delete(l))),
    onStatus: jest.fn((l) => {
      listeners.status.add(l);
      l("connected");
      return () => listeners.status.delete(l);
    }),
    close: jest.fn(),
  } satisfies ChatConnection;
  return {
    connection,
    receive: (m: EventMessage & { eventId: string }) => act(() => listeners.message.forEach((l) => l(m))),
    typing: (t: TypingEvent) => act(() => listeners.typing.forEach((l) => l(t))),
    status: (s: ConnectionStatus) => act(() => listeners.status.forEach((l) => l(s))),
  };
}

const createMock = createChatConnection as jest.MockedFunction<typeof createChatConnection>;

function renderChat(props: Partial<Parameters<typeof EventChat>[0]> = {}) {
  return render(
    <EventChat eventId="1" eventTitle="Afterwork" me={me} canChat preview={[]} {...props} />,
  );
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("typingLabel", () => {
  it("formule l'indicateur selon le nombre de personnes", () => {
    expect(typingLabel([])).toBeNull();
    expect(typingLabel(["Tom"])).toBe("Tom écrit…");
    expect(typingLabel(["Tom", "Inès"])).toBe("Tom et Inès écrivent…");
    expect(typingLabel(["Tom", "Inès", "Hugo"])).toBe("Plusieurs personnes écrivent…");
  });
});

describe("EventChat (FRONT-05)", () => {
  beforeEach(() => {
    createMock.mockReset();
    setVisibility("visible");
    document.title = "Afterwork · Fluently";
  });

  it("affiche les derniers messages en lecture seule sans se connecter", () => {
    renderChat({ me: null, canChat: false, preview: [message("p1")] });
    expect(screen.getByText("Message p1")).toBeInTheDocument();
    expect(screen.getByText(/Connectez-vous et rejoignez/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Votre message")).not.toBeInTheDocument();
    expect(createMock).not.toHaveBeenCalled();
  });

  it("explique que le chat est réservé quand la participation n'est pas acceptée", () => {
    renderChat({ canChat: false });
    expect(screen.getByText(/réservé à l'hôte et aux participants acceptés/)).toBeInTheDocument();
    expect(screen.getByText("Aucun message pour le moment.")).toBeInTheDocument();
  });

  it("rejoint la salle, affiche l'historique et l'état de connexion", async () => {
    const fake = fakeConnection([message("h1"), message("h2", me, "Mon message")]);
    createMock.mockReturnValue(fake.connection);
    renderChat();

    expect(await screen.findByText("Message h1")).toBeInTheDocument();
    expect(fake.connection.join).toHaveBeenCalledWith("1");
    expect(screen.getByText("En ligne")).toBeInTheDocument();
    expect(screen.getByText(/^Vous ·/)).toBeInTheDocument();

    fake.status("disconnected");
    expect(screen.getByText(/Hors ligne/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Envoyer" })).toBeDisabled();
  });

  it("signale l'échec de connexion à la salle", async () => {
    const fake = fakeConnection();
    fake.connection.join.mockRejectedValue(new Error("Vous ne participez pas à cet événement."));
    createMock.mockReturnValue(fake.connection);
    renderChat();
    expect(await screen.findByRole("alert")).toHaveTextContent("ne participez pas");
  });

  it("envoie un message avec Entrée, l'affiche tout de suite puis le confirme", async () => {
    const fake = fakeConnection();
    let confirm: (m: EventMessage) => void = () => {};
    fake.connection.send.mockReturnValue(new Promise((resolve) => (confirm = resolve)));
    createMock.mockReturnValue(fake.connection);
    const user = userEvent.setup();
    const { unmount } = renderChat();
    await act(async () => {});

    const input = screen.getByLabelText("Votre message");
    await user.type(input, "Salut tout le monde{Enter}");
    expect(fake.connection.send).toHaveBeenCalledWith("1", "Salut tout le monde");
    expect(input).toHaveValue("");
    expect(screen.getByText("Salut tout le monde").closest("li")).toHaveClass("opacity-60");

    // Le serveur diffuse le message avant de répondre à l'émetteur : pas de doublon.
    const saved = message("s1", me, "Salut tout le monde");
    fake.receive(saved);
    await act(async () => confirm(saved));
    expect(screen.getAllByText("Salut tout le monde")).toHaveLength(1);
    expect(screen.getByText("Salut tout le monde").closest("li")).not.toHaveClass("opacity-60");

    unmount();
    expect(fake.connection.close).toHaveBeenCalled();
  });

  it("Maj+Entrée insère un saut de ligne sans envoyer", async () => {
    const fake = fakeConnection();
    createMock.mockReturnValue(fake.connection);
    const user = userEvent.setup();
    renderChat();
    await act(async () => {});
    await user.type(screen.getByLabelText("Votre message"), "ligne 1{Shift>}{Enter}{/Shift}ligne 2");
    expect(fake.connection.send).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Votre message")).toHaveValue("ligne 1\nligne 2");
  });

  it("restaure le brouillon et affiche l'erreur si l'envoi échoue", async () => {
    const fake = fakeConnection();
    fake.connection.send.mockRejectedValue(new Error("Le serveur de chat ne répond pas."));
    createMock.mockReturnValue(fake.connection);
    const user = userEvent.setup();
    renderChat();
    await act(async () => {});

    await user.type(screen.getByLabelText("Votre message"), "Coucou");
    await user.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ne répond pas");
    expect(screen.getByLabelText("Votre message")).toHaveValue("Coucou");
    expect(screen.queryByRole("list", { name: "Messages" })).not.toBeInTheDocument();
  });

  it("ajoute les messages reçus et ignore ceux d'un autre événement", async () => {
    const fake = fakeConnection();
    createMock.mockReturnValue(fake.connection);
    renderChat();
    await act(async () => {});

    fake.receive(message("r1", tom, "Hello"));
    fake.receive({ ...message("r2", tom, "Ailleurs"), eventId: "2" });
    const list = screen.getByRole("list", { name: "Messages" });
    expect(within(list).getByText("Hello")).toBeInTheDocument();
    expect(screen.queryByText("Ailleurs")).not.toBeInTheDocument();
  });

  it("affiche qui écrit et retire l'indicateur à la fin ou après expiration", async () => {
    jest.useFakeTimers();
    try {
      const fake = fakeConnection();
      createMock.mockReturnValue(fake.connection);
      renderChat();
      await act(async () => {});

      fake.typing({ eventId: "1", user: tom, typing: true });
      fake.typing({ eventId: "1", user: ines, typing: true });
      fake.typing({ eventId: "1", user: me, typing: true }); // soi-même : ignoré
      fake.typing({ eventId: "2", user: tom, typing: true }); // autre événement : ignoré
      expect(screen.getByText("Tom et Inès écrivent…")).toBeInTheDocument();

      fake.typing({ eventId: "1", user: tom, typing: false });
      expect(screen.getByText("Inès écrit…")).toBeInTheDocument();

      act(() => jest.advanceTimersByTime(TYPING_EXPIRY_MS));
      expect(screen.queryByText(/écrit…/)).not.toBeInTheDocument();
    } finally {
      jest.useRealTimers();
    }
  });

  it("signale la saisie au serveur puis son arrêt après une pause ou à l'effacement", async () => {
    jest.useFakeTimers();
    try {
      const fake = fakeConnection();
      createMock.mockReturnValue(fake.connection);
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      renderChat();
      await act(async () => {});

      const input = screen.getByLabelText("Votre message");
      await user.type(input, "abc");
      expect(fake.connection.setTyping).toHaveBeenCalledTimes(1);
      expect(fake.connection.setTyping).toHaveBeenLastCalledWith("1", true);

      act(() => jest.advanceTimersByTime(TYPING_IDLE_MS));
      expect(fake.connection.setTyping).toHaveBeenLastCalledWith("1", false);

      await user.type(input, "d");
      await user.clear(input);
      expect(fake.connection.setTyping).toHaveBeenLastCalledWith("1", false);
    } finally {
      jest.useRealTimers();
    }
  });

  it("notifie les messages reçus quand l'onglet est en arrière-plan", async () => {
    const NotificationMock = jest.fn() as unknown as typeof Notification & jest.Mock;
    Object.assign(NotificationMock, { permission: "granted" });
    Object.defineProperty(window, "Notification", { value: NotificationMock, configurable: true });

    const fake = fakeConnection();
    createMock.mockReturnValue(fake.connection);
    renderChat();
    await act(async () => {});

    setVisibility("hidden");
    fake.receive(message("n1", tom, "Tu viens ?"));
    fake.receive(message("n2", ines, "On est là"));
    fake.receive(message("n3", me, "Mon propre message"));
    expect(document.title).toBe("(2) Afterwork · Fluently");
    expect(NotificationMock).toHaveBeenCalledTimes(2);
    expect(NotificationMock).toHaveBeenCalledWith("Tom · Afterwork", {
      body: "Tu viens ?",
      tag: "fluently-chat-1",
    });

    act(() => setVisibility("visible"));
    expect(document.title).toBe("Afterwork · Fluently");
  });

  it("propose d'activer les notifications et mémorise la réponse", async () => {
    const requestPermission = jest.fn().mockResolvedValue("granted");
    Object.defineProperty(window, "Notification", {
      value: Object.assign(jest.fn(), { permission: "default", requestPermission }),
      configurable: true,
    });
    const fake = fakeConnection();
    createMock.mockReturnValue(fake.connection);
    const user = userEvent.setup();
    renderChat();
    await act(async () => {});

    await user.click(screen.getByRole("button", { name: /Être notifié/ }));
    expect(requestPermission).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Être notifié/ })).not.toBeInTheDocument();
  });
});
