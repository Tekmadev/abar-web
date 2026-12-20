import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DishPhoto } from './dish-photo';

const uploadDishPhotoAction = vi.hoisted(() => vi.fn());
vi.mock('@/lib/dashboard/menu-actions', () => ({ uploadDishPhotoAction }));
const picture = vi.hoisted(() => ({
  openPhoto: vi.fn(),
  closePhoto: vi.fn(),
  cutPhoto: vi.fn(),
}));
vi.mock('@/lib/dashboard/photo-picture', () => picture);
vi.mock('@/lib/env/public', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199' },
}));

const RESTAURANT = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const PATH = `${RESTAURANT}/items/3f2c1b0a-9d8e-4c7b-8a69-5f4e3d2c1b0a`;
const UPRIGHT = { width: 3000, height: 4000, image: new Image(), address: 'blob:photo' };
const FILE = new File(['photo'], 'plate.jpg', { type: 'image/jpeg' });

const changed = vi.fn();
function Dish({ path = null }: { path?: string | null }) {
  const [photo, setPhoto] = useState(path);
  return (
    <DishPhoto
      restaurantId={RESTAURANT}
      path={photo}
      onChange={(next) => {
        changed(next);
        setPhoto(next);
      }}
    />
  );
}

beforeEach(() => {
  picture.openPhoto.mockResolvedValue({ ok: true, photo: UPRIGHT });
  picture.cutPhoto.mockResolvedValue(new Blob(['jpeg'], { type: 'image/jpeg' }));
  uploadDishPhotoAction.mockResolvedValue({ ok: true, photoPath: PATH });
  // jsdom has no pointers to hold.
  Element.prototype.setPointerCapture = vi.fn();
});
afterEach(() => {
  vi.clearAllMocks();
});

const words = 'menuPage.dish.photo' as const;
const button = (name: string) => screen.getByRole('button', { name });
const choose = (user: ReturnType<typeof userEvent.setup>) =>
  user.upload(screen.getByLabelText(tStaff(`${words}.title`), { selector: 'input' }), FILE);
const frame = () => screen.findByRole('button', { name: tStaff(`${words}.place.move`) });
const use = () => button(tStaff(`${words}.place.use`));
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
/** The part of the photo that was cut out last. */
const area = () =>
  picture.cutPhoto.mock.lastCall?.[1] as Record<'left' | 'top' | 'width' | 'height', number>;

describe("a dish's photo", () => {
  it('is chosen, placed, stored, and shown', async () => {
    const user = userEvent.setup();
    const { container } = render(<Dish />);
    expect(container.querySelector('img')).toBeNull();
    await choose(user);
    await frame();
    await user.click(use());
    await closed();
    // As it opened: the widest part, from the middle.
    expect(picture.cutPhoto).toHaveBeenCalledWith(UPRIGHT, {
      left: 0,
      top: 875,
      width: 3000,
      height: 2250,
    });
    const [restaurant, form] = uploadDishPhotoAction.mock.lastCall as [string, FormData];
    expect(restaurant).toBe(RESTAURANT);
    expect(form.get('photo')).toBeInstanceOf(Blob);
    expect(changed).toHaveBeenCalledWith(PATH);
    expect(screen.getByRole('status')).toHaveTextContent(tStaff(`${words}.added`));
    expect(container.querySelector('img')?.src).toContain(`${PATH}/card.webp`);
    // Back where it started, also in Safari, which does not focus a button that is pressed.
    await waitFor(() => {
      expect(button(tStaff(`${words}.change`))).toHaveFocus();
    });
  });

  it('moves with the arrow keys and with a finger', async () => {
    const user = userEvent.setup();
    render(<Dish />);
    await choose(user);
    (await frame()).focus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    await user.click(use());
    await closed();
    expect(area().top).toBeCloseTo(875 - 225);

    await choose(user);
    const held = await frame();
    held.getBoundingClientRect = () => new DOMRect(0, 0, 400, 300);
    const finger = (pointerId: number, clientY: number) => ({ pointerId, clientX: 200, clientY });
    fireEvent.pointerMove(held, finger(1, 250));
    fireEvent.pointerDown(held, finger(1, 100));
    fireEvent.pointerMove(held, finger(1, 40));
    fireEvent.pointerUp(held, finger(1, 40));
    fireEvent.pointerMove(held, finger(1, 300));
    await user.click(use());
    // Only what was dragged while held: a fifth of the frame, up.
    await waitFor(() => {
      expect(area().top).toBeCloseTo(875 + 450);
    });
  });

  it('comes closer when two fingers spread', async () => {
    const user = userEvent.setup();
    render(<Dish />);
    await choose(user);
    const held = await frame();
    held.getBoundingClientRect = () => new DOMRect(0, 0, 400, 300);
    const finger = (pointerId: number, clientX: number) => ({ pointerId, clientX, clientY: 150 });
    fireEvent.pointerDown(held, finger(1, 150));
    fireEvent.pointerDown(held, finger(2, 250));
    fireEvent.pointerMove(held, finger(1, 100));
    fireEvent.pointerMove(held, finger(2, 300));
    // One finger left moves the photo again, without a jump.
    fireEvent.pointerUp(held, finger(2, 300));
    fireEvent.pointerMove(held, finger(1, 100));
    await user.click(use());
    await closed();
    const { left, width, height } = area();
    expect([width, height]).toEqual([1500, 1125]);
    // Spread evenly around the middle, so it is still the middle.
    expect(Math.abs(left - 750)).toBeLessThan(50);
  });

  it('comes closer and goes back', async () => {
    const user = userEvent.setup();
    render(<Dish />);
    await choose(user);
    await frame();
    expect(button(tStaff(`${words}.place.zoomOut`))).toBeDisabled();
    await user.click(button(tStaff(`${words}.place.zoomIn`)));
    await user.click(button(tStaff(`${words}.place.zoomIn`)));
    await user.click(button(tStaff(`${words}.place.zoomOut`)));
    await user.click(use());
    await closed();
    expect(area()).toMatchObject({ width: 2400, height: 1800 });
  });

  it('changes nothing when the owner cancels, and gives the file back', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Dish path={PATH} />);
    await choose(user);
    await frame();
    await user.click(button(tStaff('menuPage.cancel')));
    await closed();
    expect(changed).not.toHaveBeenCalled();
    expect(uploadDishPhotoAction).not.toHaveBeenCalled();
    unmount();
    expect(picture.closePhoto).toHaveBeenCalledWith(UPRIGHT);
  });

  it('comes off the dish', async () => {
    const user = userEvent.setup();
    const { container } = render(<Dish path={PATH} />);
    await user.click(button(tStaff(`${words}.remove`)));
    expect(changed).toHaveBeenCalledWith(null);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(tStaff(`${words}.removed`));
    // The button that was pressed is gone: the one to add a photo has the focus.
    expect(button(tStaff(`${words}.add`))).toHaveFocus();
  });

  it('says what is wrong with a file', async () => {
    const user = userEvent.setup();
    render(<Dish />);
    picture.openPhoto.mockResolvedValueOnce({ ok: false, error: 'not_an_image' });
    await choose(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(tStaff(`${words}.errors.type`));
    picture.openPhoto.mockResolvedValueOnce({ ok: false, error: 'too_small' });
    await choose(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('at least 600 pixels wide');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('stays to try again when it could not be stored', async () => {
    const user = userEvent.setup();
    render(<Dish />);
    await choose(user);
    await frame();
    for (const [error, text] of [
      ['unavailable', tStaff(`${words}.errors.failed`)],
      ['signed_out', tStaff('menuPage.errors.signed_out')],
    ] as const) {
      uploadDishPhotoAction.mockResolvedValueOnce({ ok: false, error });
      await user.click(use());
      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(text);
      });
    }
    picture.cutPhoto.mockResolvedValueOnce(null);
    await user.click(use());
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(tStaff(`${words}.errors.type`));
    });
    expect(changed).not.toHaveBeenCalled();
    await user.click(use());
    await closed();
    expect(changed).toHaveBeenCalledWith(PATH);
  });
});
