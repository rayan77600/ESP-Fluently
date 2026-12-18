import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CheckinPassCard } from "@/components/checkin/CheckinPassCard";
import { HostCheckin, RESCAN_DELAY_MS } from "@/components/checkin/HostCheckin";
import { checkIn, getCheckinPass } from "@/lib/api/checkin";
import { ApiError } from "@/lib/api/client";

jest.mock("@/lib/api/checkin", () => ({ checkIn: jest.fn(), getCheckinPass: jest.fn() }));

// La caméra n'existe pas en test : le faux scanner expose un bouton qui simule un décodage.
let simulateScan: (value: string) => void = () => {};
jest.mock("@/components/checkin/QrScannerView", () => ({
  QrScannerView: ({ onScan }: { onScan: (value: string) => void }) => {
    simulateScan = onScan;
    return <div data-testid="scanner" />;
  },
}));

const checkInMock = checkIn as jest.MockedFunction<typeof checkIn>;
const getPassMock = getCheckinPass as jest.MockedFunction<typeof getCheckinPass>;

const arrival = (firstName: string) => ({
  participant: { id: firstName, firstName },
  checkedInAt: "2027-01-15T18:05:00.000Z",
});

describe("CheckinPassCard (participant)", () => {
  beforeEach(() => getPassMock.mockReset());

  it("affiche le QR code et le code de secours", async () => {
    getPassMock.mockResolvedValue({ qrToken: "FLY-1-AB12CD", expiresAt: "2027-01-15T20:00:00.000Z" });
    const user = userEvent.setup();
    render(<CheckinPassCard eventId="1" />);
    await user.click(screen.getByRole("button", { name: "Afficher mon QR code" }));

    expect(getPassMock).toHaveBeenCalledWith("1");
    expect(await screen.findByLabelText("Code de secours")).toHaveTextContent("FLY-1-AB12CD");
    expect(screen.getByTitle("QR code de check-in")).toBeInTheDocument();
    expect(screen.getByText(/Valable jusqu'à/)).toBeInTheDocument();
  });

  it("affiche l'erreur de l'API", async () => {
    getPassMock.mockRejectedValue(new ApiError(403, "Votre participation n'est pas acceptée."));
    const user = userEvent.setup();
    render(<CheckinPassCard eventId="1" />);
    await user.click(screen.getByRole("button", { name: "Afficher mon QR code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("n'est pas acceptée");
  });

  it("affiche un message générique pour une erreur inconnue", async () => {
    getPassMock.mockRejectedValue(new Error("boom"));
    const user = userEvent.setup();
    render(<CheckinPassCard eventId="1" />);
    await user.click(screen.getByRole("button", { name: "Afficher mon QR code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Impossible d'afficher");
  });
});

describe("HostCheckin (hôte)", () => {
  beforeEach(() => {
    checkInMock.mockReset();
    Object.defineProperty(navigator, "vibrate", { value: jest.fn(), configurable: true });
  });

  it("enregistre un participant scanné et l'ajoute aux arrivées", async () => {
    checkInMock.mockResolvedValue(arrival("Tom"));
    render(<HostCheckin eventId="1" />);
    expect(screen.getByText("Personne n'est encore arrivé.")).toBeInTheDocument();

    await act(async () => simulateScan("FLY-1-AB12CD"));

    expect(checkInMock).toHaveBeenCalledWith("1", "FLY-1-AB12CD");
    expect(screen.getByRole("status")).toHaveTextContent("Tom est enregistré·e");
    expect(screen.getByRole("heading", { name: "Arrivées (1)" })).toBeInTheDocument();
    expect(navigator.vibrate).toHaveBeenCalledWith(80);
  });

  it("ignore un même QR décodé plusieurs fois de suite", async () => {
    jest.useFakeTimers();
    try {
      checkInMock.mockResolvedValue(arrival("Tom"));
      render(<HostCheckin eventId="1" />);
      await act(async () => simulateScan("FLY-1-AB12CD"));
      await act(async () => simulateScan("FLY-1-AB12CD"));
      expect(checkInMock).toHaveBeenCalledTimes(1);

      act(() => jest.advanceTimersByTime(RESCAN_DELAY_MS + 1));
      checkInMock.mockRejectedValue(new ApiError(409, "Ce participant est déjà enregistré."));
      await act(async () => simulateScan("FLY-1-AB12CD"));
      expect(checkInMock).toHaveBeenCalledTimes(2);
      expect(screen.getByRole("alert")).toHaveTextContent("déjà enregistré");
    } finally {
      jest.useRealTimers();
    }
  });

  it("affiche l'erreur d'un QR invalide et vibre différemment", async () => {
    checkInMock.mockRejectedValue(new ApiError(400, "QR code invalide."));
    render(<HostCheckin eventId="1" />);
    await act(async () => simulateScan("n'importe quoi"));
    expect(screen.getByRole("alert")).toHaveTextContent("QR code invalide.");
    expect(navigator.vibrate).toHaveBeenCalledWith([60, 60, 60]);
  });

  it("affiche un message générique pour une erreur inconnue", async () => {
    checkInMock.mockRejectedValue(new Error("offline"));
    render(<HostCheckin eventId="1" />);
    await act(async () => simulateScan("FLY-1-AB12CD"));
    expect(screen.getByRole("alert")).toHaveTextContent("Check-in impossible");
  });

  it("ignore un scan vide", async () => {
    render(<HostCheckin eventId="1" />);
    await act(async () => simulateScan("   "));
    expect(checkInMock).not.toHaveBeenCalled();
  });

  it("valide un code saisi à la main et vide le champ en cas de succès", async () => {
    checkInMock.mockResolvedValue(arrival("Inès"));
    const user = userEvent.setup();
    render(<HostCheckin eventId="1" />);
    const input = screen.getByLabelText("Code du participant");
    expect(screen.getByRole("button", { name: "Valider" })).toBeDisabled();

    await user.type(input, "FLY-1-ZZ99XX");
    await user.click(screen.getByRole("button", { name: "Valider" }));
    expect(checkInMock).toHaveBeenCalledWith("1", "FLY-1-ZZ99XX");
    expect(await screen.findByRole("status")).toHaveTextContent("Inès");
    expect(input).toHaveValue("");
  });

  it("garde le code saisi quand il est refusé, pour pouvoir le corriger", async () => {
    checkInMock.mockRejectedValue(new ApiError(400, "QR code invalide."));
    const user = userEvent.setup();
    render(<HostCheckin eventId="1" />);
    const input = screen.getByLabelText("Code du participant");
    await user.type(input, "FLY-1-TYPO");
    await user.click(screen.getByRole("button", { name: "Valider" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(input).toHaveValue("FLY-1-TYPO");
  });
});
