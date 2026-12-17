import { render, screen, waitFor } from "@testing-library/react";
import { QrScannerView } from "@/components/checkin/QrScannerView";

const scanner = {
  start: jest.fn<Promise<void>, []>(),
  destroy: jest.fn(),
  onDecode: (() => {}) as (result: { data: string }) => void,
};
const hasCamera = jest.fn<Promise<boolean>, []>();

jest.mock("qr-scanner", () => {
  const QrScanner = jest.fn((_video: HTMLVideoElement, onDecode: (r: { data: string }) => void) => {
    scanner.onDecode = onDecode;
    return scanner;
  });
  Object.assign(QrScanner, { hasCamera: () => hasCamera() });
  return { __esModule: true, default: QrScanner };
});

describe("QrScannerView", () => {
  beforeEach(() => {
    scanner.start.mockReset().mockResolvedValue();
    scanner.destroy.mockReset();
    hasCamera.mockReset().mockResolvedValue(true);
  });

  it("démarre la caméra et transmet les QR décodés", async () => {
    const onScan = jest.fn();
    const { unmount } = render(<QrScannerView onScan={onScan} />);
    expect(screen.getByText("Activation de la caméra…")).toBeInTheDocument();

    await waitFor(() => expect(screen.queryByText("Activation de la caméra…")).not.toBeInTheDocument());
    scanner.onDecode({ data: "FLY-1-AB12CD" });
    expect(onScan).toHaveBeenCalledWith("FLY-1-AB12CD");

    unmount();
    expect(scanner.destroy).toHaveBeenCalled();
  });

  it("utilise toujours le dernier onScan reçu", async () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = render(<QrScannerView onScan={first} />);
    await waitFor(() => expect(scanner.start).toHaveBeenCalled());
    rerender(<QrScannerView onScan={second} />);
    scanner.onDecode({ data: "x" });
    expect(second).toHaveBeenCalledWith("x");
    expect(first).not.toHaveBeenCalled();
  });

  it("signale l'absence de caméra", async () => {
    hasCamera.mockResolvedValue(false);
    render(<QrScannerView onScan={jest.fn()} />);
    expect(await screen.findByText(/Caméra indisponible/)).toBeInTheDocument();
    expect(scanner.start).not.toHaveBeenCalled();
  });

  it("signale un accès caméra refusé", async () => {
    scanner.start.mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    render(<QrScannerView onScan={jest.fn()} />);
    expect(await screen.findByText(/accès refusé/)).toBeInTheDocument();
  });

  it("signale un échec de chargement de la librairie", async () => {
    hasCamera.mockRejectedValue(new Error("load failed"));
    render(<QrScannerView onScan={jest.fn()} />);
    expect(await screen.findByText(/Caméra indisponible/)).toBeInTheDocument();
  });
});
