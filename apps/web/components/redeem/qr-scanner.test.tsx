import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { QrScanner, scannedCode } from './qr-scanner';
import { CAMERA_STORAGE_KEY } from './use-qr-camera';

/** What the camera sees next. */
const seen = vi.hoisted(() => ({ text: null as string | null }));
vi.mock('@/lib/redeem/read-qr', () => ({
  createQrReader: () => Promise.resolve(() => Promise.resolve(seen.text)),
}));

const stop = vi.fn();
const getUserMedia = vi.fn<(wanted: MediaStreamConstraints) => Promise<MediaStream>>();
const enumerateDevices = vi.fn();
const stream = (facingMode?: string) =>
  ({
    getTracks: () => [{ stop }],
    getVideoTracks: () => [{ getSettings: () => ({ facingMode }) }],
  }) as unknown as MediaStream;

beforeEach(() => {
  seen.text = null;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia, enumerateDevices },
  });
  getUserMedia.mockResolvedValue(stream('environment'));
  enumerateDevices.mockResolvedValue([{ kind: 'videoinput' }]);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
});
afterEach(() => {
  Reflect.deleteProperty(navigator, 'mediaDevices');
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('scannedCode', () => {
  it("reads Abar's payloads and a bare reward code, and nothing else", () => {
    expect(scannedCode('abar://redeem/K7M4XP')).toEqual({ kind: 'reward', code: 'K7M4XP' });
    expect(scannedCode('k7m-4xp')).toEqual({ kind: 'reward', code: 'K7M4XP' });
    expect(scannedCode('abar://guest/K7M4XP2H')).toEqual({ kind: 'points', code: 'K7M4XP2H' });
    expect(scannedCode('K7M4XP2H')).toBeNull();
    expect(scannedCode('https://example.com/menu')).toBeNull();
    expect(scannedCode('')).toBeNull();
  });
});

describe('QrScanner', () => {
  it('gives the code it sees, and turns the camera off when it goes', async () => {
    const onCode = vi.fn();
    const { unmount } = render(<QrScanner onCode={onCode} busy={false} />);
    expect(screen.getByRole('status')).toHaveTextContent(tStaff('redeem.scan.starting'));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(tStaff('redeem.scan.ready'));
    });
    expect(onCode).not.toHaveBeenCalled();
    seen.text = 'abar://redeem/K7M4XP';
    await waitFor(() => {
      expect(onCode).toHaveBeenCalledWith({ kind: 'reward', code: 'K7M4XP' });
    });
    expect(stop).not.toHaveBeenCalled();
    unmount();
    expect(stop).toHaveBeenCalled();
  });

  it('says when a QR code is not a reward', async () => {
    const onCode = vi.fn();
    seen.text = 'https://example.com/menu';
    render(<QrScanner onCode={onCode} busy={false} />);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(tStaff('redeem.scan.wrongCode'));
    });
    expect(onCode).not.toHaveBeenCalled();
  });

  it('reads nothing more while a code is checked', async () => {
    const onCode = vi.fn();
    seen.text = 'abar://redeem/K7M4XP';
    render(<QrScanner onCode={onCode} busy />);
    await waitFor(() => {
      expect(getUserMedia).toHaveBeenCalled();
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(onCode).not.toHaveBeenCalled();
  });

  it('says what to do when the camera is not allowed, or there is none', async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'));
    const { unmount } = render(<QrScanner onCode={vi.fn()} busy={false} />);
    expect(await screen.findByText(tStaff('redeem.scan.deniedTitle'))).toBeInTheDocument();
    unmount();
    getUserMedia.mockRejectedValueOnce(new DOMException('no', 'NotFoundError'));
    const second = render(<QrScanner onCode={vi.fn()} busy={false} />);
    expect(await screen.findByText(tStaff('redeem.scan.noneTitle'))).toBeInTheDocument();
    second.unmount();
    Reflect.deleteProperty(navigator, 'mediaDevices');
    render(<QrScanner onCode={vi.fn()} busy={false} />);
    expect(await screen.findByText(tStaff('redeem.scan.noneTitle'))).toBeInTheDocument();
  });

  it('switches cameras where there are two, and remembers which', async () => {
    enumerateDevices.mockResolvedValue([{ kind: 'videoinput' }, { kind: 'videoinput' }]);
    render(<QrScanner onCode={vi.fn()} busy={false} />);
    const button = await screen.findByRole('button', { name: tStaff('redeem.scan.switchCamera') });
    expect(getUserMedia.mock.calls[0]?.[0].video).toMatchObject({
      facingMode: { ideal: 'environment' },
    });
    await userEvent.click(button);
    await waitFor(() => {
      expect(getUserMedia.mock.calls.at(-1)?.[0].video).toMatchObject({
        facingMode: { ideal: 'user' },
      });
    });
    expect(window.localStorage.getItem(CAMERA_STORAGE_KEY)).toBe('user');
  });

  it('stops a camera that starts after the screen moved on', async () => {
    let ready: (value: MediaStream) => void = () => undefined;
    getUserMedia.mockReturnValueOnce(
      new Promise((resolve) => {
        ready = resolve;
      }),
    );
    const { unmount } = render(<QrScanner onCode={vi.fn()} busy={false} />);
    unmount();
    expect(stop).not.toHaveBeenCalled();
    ready(stream());
    await waitFor(() => {
      expect(stop).toHaveBeenCalled();
    });
  });
});
