import { checkIn, getCheckinPass } from "@/lib/api/checkin";
import { clearToken, setToken } from "@/lib/session";

describe("check-in (mocks)", () => {
  afterEach(() => clearToken());

  it("exige d'être connecté pour obtenir son QR code", async () => {
    await expect(getCheckinPass("1")).rejects.toMatchObject({ status: 401 });
  });

  it("enregistre un QR émis une seule fois", async () => {
    setToken("jwt");
    const pass = await getCheckinPass("1");
    expect(pass.qrToken).toMatch(/^FLY-1-[A-Z0-9]+$/);
    expect(new Date(pass.expiresAt).getTime()).toBeGreaterThan(Date.now());

    await expect(checkIn("1", pass.qrToken.toLowerCase())).resolves.toMatchObject({
      participant: { firstName: "Vous" },
    });
    await expect(checkIn("1", pass.qrToken)).rejects.toMatchObject({ status: 409 });
  });

  it("refuse un QR inconnu ou d'un autre événement", async () => {
    setToken("jwt");
    await expect(checkIn("1", "n'importe quoi")).rejects.toMatchObject({ status: 400 });
    const pass = await getCheckinPass("2");
    await expect(checkIn("1", pass.qrToken)).rejects.toThrow("autre événement");
  });

  it("accepte les codes de démonstration", async () => {
    const result = await checkIn("1", "FLY-1-DEMO1");
    expect(result.participant.firstName).toBeTruthy();
  });

  it("refuse un QR expiré", async () => {
    setToken("jwt");
    const pass = await getCheckinPass("3");
    const now = Date.now();
    const spy = jest.spyOn(Date, "now").mockReturnValue(now + 3 * 60 * 60 * 1000);
    try {
      await expect(checkIn("3", pass.qrToken)).rejects.toThrow("expiré");
    } finally {
      spy.mockRestore();
    }
  });
});
