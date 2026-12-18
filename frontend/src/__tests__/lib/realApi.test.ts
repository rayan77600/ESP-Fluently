/**
 * Appels vers le vrai backend (NEXT_PUBLIC_API_URL renseignée) avec un fetch simulé.
 * Les modules sont rechargés après avoir fixé la variable, car USE_MOCKS est évalué à l'import.
 */
import type * as AuthModule from "@/lib/api/auth";
import type * as CheckinModule from "@/lib/api/checkin";
import type * as EventsModule from "@/lib/api/events";
import type * as UsersModule from "@/lib/api/users";
import type * as SessionModule from "@/lib/session";

const API = "http://localhost:3000/api";

let auth: typeof AuthModule;
let checkin: typeof CheckinModule;
let events: typeof EventsModule;
let users: typeof UsersModule;
let session: typeof SessionModule;
let fetchMock: jest.Mock;

const backendEvent = (id: number, city: string, code: string, eventDate: string) => ({
  id,
  title: `Event ${id}`,
  description: "desc",
  city,
  address: "Quelque part",
  eventDate,
  maxParticipants: 10,
  hostId: 1,
  host: { id: 1, firstName: "Sarah" },
  eventLanguages: [{ language: { id: 1, name: code, code } }],
  participations: [],
});

function respond(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

beforeEach(async () => {
  process.env.NEXT_PUBLIC_API_URL = API;
  jest.resetModules();
  auth = await import("@/lib/api/auth");
  checkin = await import("@/lib/api/checkin");
  events = await import("@/lib/api/events");
  users = await import("@/lib/api/users");
  session = await import("@/lib/session");
  fetchMock = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  window.localStorage.clear();
});

afterAll(() => {
  delete process.env.NEXT_PUBLIC_API_URL;
});

function calledUrl(index = 0): string {
  return fetchMock.mock.calls[index][0];
}

describe("API réelle", () => {
  it("register envoie le RegisterDto et lit access_token", async () => {
    fetchMock.mockResolvedValue(respond(201, { access_token: "jwt", user: { id: 1, firstName: "M" } }));
    const payload = { email: "m@f.app", password: "secret12", firstName: "Milan", lastName: "D" };
    await expect(auth.register(payload)).resolves.toEqual({ accessToken: "jwt" });
    expect(calledUrl()).toBe(`${API}/auth/register`);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(payload);
  });

  it("getEvents filtre la ville côté serveur, le reste côté client, et pagine", async () => {
    fetchMock.mockResolvedValue(
      respond(200, [
        backendEvent(1, "Paris", "en", "2027-01-20T18:00:00Z"),
        backendEvent(2, "Paris", "es", "2027-01-10T18:00:00Z"),
        backendEvent(3, "Paris", "en", "2027-01-05T18:00:00Z"),
      ]),
    );
    const result = await events.getEvents({ city: " Paris ", language: "en", limit: 1, page: 2 });
    expect(calledUrl()).toBe(`${API}/events?city=Paris`);
    expect(result.total).toBe(2);
    expect(result.data.map((e) => e.id)).toEqual(["1"]);
  });

  it("getEvent convertit le détail et reconnaît l'utilisateur connecté", async () => {
    const body = btoa(JSON.stringify({ sub: 4 }));
    session.setToken(`h.${body}.s`);
    fetchMock.mockResolvedValue(
      respond(200, {
        ...backendEvent(7, "Paris", "en", "2027-01-20T18:00:00Z"),
        participations: [{ id: 1, status: "pending", userId: 4, user: { id: 4, firstName: "Inès" } }],
      }),
    );
    const detail = await events.getEvent("7");
    expect(calledUrl()).toBe(`${API}/events/7`);
    expect(detail.myParticipation).toEqual({ status: "PENDING" });
    expect(fetchMock.mock.calls[0][1].headers.get("Authorization")).toBe(`Bearer h.${body}.s`);
  });

  it("joinEvent appelle la route participations et convertit le statut", async () => {
    fetchMock.mockResolvedValue(respond(201, { id: 5, status: "pending", eventId: 7, userId: 4 }));
    await expect(events.joinEvent("7")).resolves.toMatchObject({ id: "5", status: "PENDING" });
    expect(calledUrl()).toBe(`${API}/participations/events/7/join`);
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
  });

  it("addPracticeLanguages résout les codes en ids et signale les échecs", async () => {
    fetchMock
      .mockResolvedValueOnce(
        respond(200, [
          { id: 1, name: "Anglais", code: "EN" },
          { id: 2, name: "Espagnol", code: "es" },
        ]),
      )
      .mockResolvedValueOnce(respond(201, {}))
      .mockResolvedValueOnce(respond(400, { message: "Langue déjà ajoutée" }));

    await expect(users.addPracticeLanguages(["en", "es", "ja"])).resolves.toEqual(["es", "ja"]);
    expect(calledUrl(0)).toBe(`${API}/languages`);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ languageId: 1, level: "beginner" });
  });

  it("addPracticeLanguages ne fait rien sans langue et échoue proprement sans référentiel", async () => {
    await expect(users.addPracticeLanguages([])).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockRejectedValue(new TypeError("offline"));
    await expect(users.addPracticeLanguages(["en"])).resolves.toEqual(["en"]);
  });

  it("check-in : récupère le QR du participant et l'envoie en qr_token", async () => {
    fetchMock.mockResolvedValueOnce(respond(200, { qrToken: "tok", expiresAt: "2027-01-15T20:00:00Z" }));
    await expect(checkin.getCheckinPass("7")).resolves.toEqual({
      qrToken: "tok",
      expiresAt: "2027-01-15T20:00:00Z",
    });
    expect(calledUrl(0)).toBe(`${API}/events/7/checkin/qr`);

    fetchMock.mockResolvedValueOnce(
      respond(201, { participant: { id: "4", firstName: "Inès" }, checkedInAt: "2027-01-15T18:00:00Z" }),
    );
    await checkin.checkIn("7", "tok");
    expect(calledUrl(1)).toBe(`${API}/events/7/checkin`);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ qr_token: "tok" });
  });
});
