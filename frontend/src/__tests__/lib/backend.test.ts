import {
  toEventDetail,
  toEventSummary,
  toParticipation,
  toStatus,
  type BackendEvent,
} from "@/lib/api/backend";
import { clearToken, getCurrentUserId, setToken } from "@/lib/session";

const BACKEND_EVENT: BackendEvent = {
  id: 7,
  title: "Afterwork English",
  description: null,
  city: "Paris",
  address: "Le Comptoir Général",
  eventDate: "2027-01-15T18:00:00.000Z",
  maxParticipants: 10,
  hostId: 1,
  host: { id: 1, firstName: "Sarah", lastName: "L", profilePicture: "/sarah.png" },
  eventLanguages: [{ language: { id: 2, name: "Anglais", code: "en" } }],
  participations: [
    { id: 1, status: "accepted", userId: 3, user: { id: 3, firstName: "Tom" } },
    { id: 2, status: "pending", userId: 4, user: { id: 4, firstName: "Inès" } },
    { id: 3, status: "refused", userId: 5, user: { id: 5, firstName: "Hugo" } },
  ],
};

describe("conversion des réponses du backend", () => {
  it("convertit les statuts de participation", () => {
    expect(toStatus("pending")).toBe("PENDING");
    expect(toStatus("accepted")).toBe("ACCEPTED");
    expect(toStatus("refused")).toBe("DECLINED");
  });

  it("convertit un événement en aperçu", () => {
    expect(toEventSummary(BACKEND_EVENT)).toEqual({
      id: "7",
      title: "Afterwork English",
      description: "",
      city: "Paris",
      location: "Le Comptoir Général",
      eventDate: "2027-01-15T18:00:00.000Z",
      languages: [{ code: "en", name: "Anglais" }],
      maxParticipants: 10,
      participantsCount: 1,
      host: { id: "1", firstName: "Sarah", avatarUrl: "/sarah.png" },
    });
  });

  it("se contente du strict minimum quand les relations ne sont pas chargées", () => {
    const summary = toEventSummary({
      ...BACKEND_EVENT,
      address: null,
      host: undefined,
      eventLanguages: undefined,
      participations: undefined,
    });
    expect(summary.location).toBe("Paris");
    expect(summary.host).toEqual({ id: "1", firstName: "Hôte" });
    expect(summary.languages).toEqual([]);
    expect(summary.participantsCount).toBe(0);
  });

  it("ne liste que les participants acceptés et retrouve ma participation", () => {
    const detail = toEventDetail(BACKEND_EVENT, "4");
    expect(detail.participants.map((p) => p.firstName)).toEqual(["Tom"]);
    expect(detail.myParticipation).toEqual({ status: "PENDING" });
    expect(toEventDetail(BACKEND_EVENT, null).myParticipation).toBeNull();
    expect(toEventDetail(BACKEND_EVENT, "99").myParticipation).toBeNull();
  });

  it("convertit une participation", () => {
    expect(
      toParticipation({ id: 9, status: "pending", eventId: 7, joinedAt: "2027-01-01T00:00:00Z" }),
    ).toEqual({ id: "9", eventId: "7", status: "PENDING", joinedAt: "2027-01-01T00:00:00Z" });
    expect(toParticipation({ id: 9, status: "accepted" }).eventId).toBe("");
  });
});

describe("getCurrentUserId", () => {
  afterEach(() => clearToken());

  function jwt(payload: object) {
    const body = btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return `header.${body}.signature`;
  }

  it("lit le claim sub du JWT", () => {
    setToken(jwt({ sub: 42, email: "a@b.c" }));
    expect(getCurrentUserId()).toBe("42");
  });

  it("renvoie null sans token, sans sub ou avec un token illisible", () => {
    expect(getCurrentUserId()).toBeNull();
    setToken(jwt({ email: "a@b.c" }));
    expect(getCurrentUserId()).toBeNull();
    setToken("pas-un-jwt");
    expect(getCurrentUserId()).toBeNull();
    setToken("a.%%%.c");
    expect(getCurrentUserId()).toBeNull();
  });
});
