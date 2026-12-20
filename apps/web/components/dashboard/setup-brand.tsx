'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { RestaurantSetup } from '@tekmadev/abar-shared/schemas';
import { defaultTheme, type ThemeContrast } from '@tekmadev/abar-shared/theme';
import { Check, ImageUp, Pipette } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  type ChangeEvent,
  startTransition,
  type SubmitEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import { PhotoTile } from '@/components/diner/parts';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field-base';
import { Spinner } from '@/components/ui/spinner';
import { usePageLive } from '@/components/ui/typed-before-hydration';
import { track } from '@/lib/analytics/client';
import { cn } from '@/lib/cn';
import { LOGO_MIN_SIDE } from '@/lib/dashboard/logo-limits';
import { drawLogo, storedLogoColor } from '@/lib/dashboard/logo-picture';
import { saveColorAction, uploadLogoAction } from '@/lib/dashboard/setup-actions';
import {
  colorCode,
  ratioText,
  sameTheme,
  type SaveColorResult,
  type Swatch,
  swatchesFor,
  type SwatchKey,
  type UploadLogoResult,
} from '@/lib/dashboard/setup-flow';
import { mediaUrl } from '@/lib/restaurants/labels';

import { PhonePreview } from './phone-preview';
import { SetupFrame } from './setup-frame';
import { ExitLink, SetupSection, SetupTextField } from './setup-parts';

type LogoProblem = Extract<UploadLogoResult, { ok: false }>['error'];
type ColorProblem = Extract<SaveColorResult, { ok: false }>['error'];

function logoProblemMessage(problem: LogoProblem): string {
  switch (problem) {
    case 'not_an_image':
      return tStaff('setup.errors.logoType');
    case 'too_small':
      return tStaff('setup.errors.logoSmall', { min: LOGO_MIN_SIDE });
    case 'signed_out':
      return tStaff('setup.errors.signedOut');
    case 'not_found':
      return tStaff('setup.errors.notFound');
    case 'invalid':
    case 'unavailable':
      return tStaff('setup.errors.logoFailed');
  }
}

function colorProblemMessage(problem: ColorProblem): string {
  if (problem === 'signed_out') return tStaff('setup.errors.signedOut');
  if (problem === 'not_found') return tStaff('setup.errors.notFound');
  return tStaff('setup.errors.failed');
}

const LOGO_TYPES = 'image/png,image/jpeg,image/webp,image/svg+xml';
const CHECKS = ['button', 'header', 'soft'] as const satisfies readonly (keyof ThemeContrast)[];

export interface SetupBrandProps {
  setup: RestaurantSetup;
  hrefs: { setup: string; exit: string };
  /** This restaurant in the setup pages' address. */
  slug: string;
  /** Where this came from, once the restaurant is open: then it is no step, and goes back there. */
  back?: string;
}

/**
 * Step 2 (C1): the logo, and the colors that come from it. The colors are worked out here as they
 * are chosen (the shared theme engine), and once more by the server when they are saved.
 */
export function SetupBrand({ setup, hrefs, slug, back }: SetupBrandProps) {
  const router = useRouter();
  const live = usePageLive();
  const saved = setup.theme?.colors ?? null;
  const [logoPath, setLogoPath] = useState(setup.logo_path);
  const [logoColor, setLogoColor] = useState<string | null>(null);
  /** The logo has been looked at: without a color then, it has none. */
  const [logoRead, setLogoRead] = useState(false);
  const [ownColor, setOwnColor] = useState(saved?.headerBg ?? null);
  const [chosen, setChosen] = useState<SwatchKey | null>(saved === null ? null : 'own');
  const [hex, setHex] = useState('');
  const [uploading, setUploading] = useState(false);
  const [logoProblem, setLogoProblem] = useState<LogoProblem | null>(null);
  const [hexProblem, setHexProblem] = useState(false);
  const [colorMissing, setColorMissing] = useState(false);
  const [failed, setFailed] = useState<ColorProblem | null>(null);
  const [busy, setBusy] = useState<'continue' | 'exit' | 'back' | null>(null);
  const [status, setStatus] = useState('');

  const fileRef = useRef<HTMLInputElement>(null);
  const hexRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const failedRef = useRef<HTMLDivElement>(null);
  const colorsId = useId();
  const logoErrorId = useId();

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (failed !== null) failedRef.current?.focus();
  }, [failed]);

  // Coming back: the first color is the stored logo's again, and the saved one is marked.
  const storedLogo = mediaUrl(setup.logo_path, 'logo');
  useEffect(() => {
    if (storedLogo === null) return undefined;
    let left = false;
    void storedLogoColor(storedLogo).then((color) => {
      if (left) return;
      setLogoRead(true);
      if (color === null) return;
      setLogoColor(color);
      const match =
        saved && swatchesFor(color, null).find((each) => sameTheme(each.proposal.colors, saved));
      if (match) {
        setChosen(match.key);
        setOwnColor(null);
      }
    });
    return () => {
      left = true;
    };
    // Once: what was stored when the page opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const swatches = swatchesFor(logoColor, ownColor);
  const choice = swatches.find(({ key }) => key === chosen) ?? null;
  const theme = choice?.proposal.colors ?? saved ?? defaultTheme;
  const logo = mediaUrl(logoPath, 'logo');

  const choose = (key: SwatchKey) => {
    setChosen(key);
    setColorMissing(false);
  };
  const pickOwn = (color: string) => {
    setOwnColor(color);
    choose('own');
  };

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // The same file can be chosen again after a problem.
    event.target.value = '';
    if (file === undefined || uploading) return;
    setUploading(true);
    setLogoProblem(null);
    setStatus(tStaff('setup.brand.uploading'));
    const drawn = await drawLogo(file);
    const form = new FormData();
    if (drawn.ok) form.set('logo', drawn.picture);
    const result: UploadLogoResult = drawn.ok
      ? await uploadLogoAction(setup.id, form).catch((): UploadLogoResult => ({
          ok: false,
          error: 'unavailable',
        }))
      : drawn;
    setUploading(false);
    if (!result.ok || !drawn.ok) {
      setStatus('');
      setLogoProblem(result.ok ? 'unavailable' : result.error);
      return;
    }
    setStatus(tStaff('setup.brand.saved'));
    setLogoPath(result.logoPath);
    setLogoRead(true);
    setLogoColor(drawn.color);
    track('setup_logo_uploaded', { has_color: drawn.color !== null });
    // A color picked by hand stays; anything else follows the new logo.
    setChosen((last) => (last === 'own' ? last : drawn.color === null ? null : 'logo'));
    if (drawn.color !== null) setColorMissing(false);
  };

  const here = `${hrefs.setup}?restaurant=${slug}`;
  const next = {
    continue: back ?? `${here}&step=menu`,
    exit: hrefs.exit,
    back: `${here}&step=basics`,
  };

  /** Busy until the next page is there, and not when the Back button brings this one again. */
  const leave = (href: string) => {
    startTransition(() => {
      router.push(href);
      setBusy(null);
    });
  };

  const save = async (then: 'continue' | 'exit' | 'back') => {
    if (busy !== null || uploading) return;
    setFailed(null);
    const typed = hex.trim();
    if (then !== 'back' && typed !== '' && colorCode(typed) === null) {
      setHexProblem(true);
      hexRef.current?.focus();
      return;
    }
    if (choice === null) {
      if (then !== 'continue') {
        router.push(next[then]);
        return;
      }
      setColorMissing(true);
      hexRef.current?.focus();
      return;
    }
    setBusy(then);
    const result = await saveColorAction(setup.id, { base: choice.base, key: choice.key }).catch(
      (): SaveColorResult => ({ ok: false, error: 'unavailable' }),
    );
    if (!result.ok) {
      setBusy(null);
      setFailed(result.error);
      return;
    }
    if (then === 'continue' && back === undefined) track('setup_step_saved', { step: 'brand' });
    leave(next[then]);
  };

  const noColor = logoRead && logoColor === null;
  return (
    <SetupFrame
      wide
      step={back === undefined ? 'brand' : null}
      title={
        back === undefined
          ? tStaff('setup.title', { restaurant: setup.name })
          : tStaff('settingsPage.about.look')
      }
      titleRef={titleRef}
      exit={
        back === undefined ? (
          <Button
            variant="secondary"
            size="sm"
            loading={busy === 'exit'}
            disabled={!live || busy !== null || uploading}
            onClick={() => void save('exit')}
          >
            {tStaff('setup.saveAndExit')}
          </Button>
        ) : (
          <ExitLink href={back} />
        )
      }
    >
      <form
        noValidate
        onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
          event.preventDefault();
          void save('continue');
        }}
        className="flex flex-col gap-5"
      >
        {failed === null ? null : (
          <div ref={failedRef} tabIndex={-1} className="focus-visible:outline-none">
            <Banner tone="danger" title={colorProblemMessage(failed)} />
          </div>
        )}

        {/* On a phone the preview comes right after the colors it shows; on a wide screen it
            stays in view beside everything. */}
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:grid-rows-[auto_auto_auto_1fr] lg:gap-x-10">
          <SetupSection title={tStaff('setup.brand.logo')}>
            <div className="flex flex-wrap items-center gap-4 sm:flex-nowrap">
              {logo === null ? (
                <span
                  aria-hidden="true"
                  className="flex size-20 shrink-0 items-center justify-center rounded-card bg-sunken font-heading text-h1 text-ink"
                >
                  {setup.name.charAt(0)}
                </span>
              ) : (
                <PhotoTile src={logo} className="size-20 border border-line bg-surface" />
              )}
              <div className="flex min-w-48 flex-1 flex-col items-start gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!live || busy !== null || uploading}
                  leadingIcon={uploading ? <Spinner /> : <ImageUp />}
                  aria-describedby={logoProblem === null ? undefined : logoErrorId}
                  onClick={() => {
                    fileRef.current?.click();
                  }}
                >
                  {tStaff(
                    uploading
                      ? 'setup.brand.uploading'
                      : logo === null
                        ? 'setup.brand.upload'
                        : 'setup.brand.replace',
                  )}
                </Button>
                <p className="text-small text-muted">{tStaff('setup.brand.logoBody')}</p>
              </div>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept={LOGO_TYPES}
              aria-label={tStaff('setup.brand.logo')}
              tabIndex={-1}
              className="sr-only"
              onChange={(event) => void upload(event)}
            />
            {logoProblem === null ? null : (
              <div role="alert">
                <FieldError id={logoErrorId}>{logoProblemMessage(logoProblem)}</FieldError>
              </div>
            )}
            <p role="status" className="sr-only">
              {status}
            </p>
          </SetupSection>

          <SetupSection
            title={tStaff('setup.brand.colors')}
            body={
              logoColor !== null
                ? tStaff('setup.brand.colorsFromLogo')
                : noColor
                  ? tStaff('setup.brand.colorsNeutral')
                  : ownColor === null
                    ? tStaff('setup.brand.colorsStart')
                    : undefined
            }
          >
            {swatches.length === 0 ? null : (
              <Swatches
                label={tStaff('setup.brand.swatches.label')}
                swatches={swatches}
                chosen={chosen}
                onChoose={choose}
              />
            )}
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-end gap-3">
                <SetupTextField
                  ref={hexRef}
                  label={tStaff('setup.brand.hex')}
                  value={hex}
                  // The color in use. None before one is chosen: Abar's would look like a choice.
                  placeholder={choice === null ? undefined : theme.primary}
                  maxLength={7}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  aria-invalid={hexProblem || colorMissing ? true : undefined}
                  aria-describedby={hexProblem || colorMissing ? `${colorsId}-error` : undefined}
                  className="w-32 sm:w-44"
                  onValueChange={(typed) => {
                    setHex(typed);
                    setHexProblem(false);
                    // Three digits can still become six: wait for the whole code.
                    const color = typed.replace('#', '').length === 6 ? colorCode(typed) : null;
                    if (color !== null) pickOwn(color);
                  }}
                  onBlur={() => {
                    const color = colorCode(hex);
                    if (color !== null) pickOwn(color);
                    else setHexProblem(hex.trim() !== '');
                  }}
                />
                <label className="relative inline-flex h-input cursor-pointer items-center gap-2 rounded-input px-4 text-body font-medium text-ink ring-line-strong focus-within:ring-ink hover:bg-sunken">
                  <Pipette aria-hidden="true" className="size-5" />
                  {tStaff('setup.brand.pick')}
                  <input
                    type="color"
                    value={ownColor ?? theme.primary}
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                    onChange={(event) => {
                      setHex('');
                      setHexProblem(false);
                      pickOwn(event.target.value.toUpperCase());
                    }}
                  />
                </label>
              </div>
              {hexProblem || colorMissing ? (
                <FieldError id={`${colorsId}-error`}>
                  {tStaff(hexProblem ? 'setup.errors.hex' : 'setup.errors.color')}
                </FieldError>
              ) : null}
            </div>
          </SetupSection>

          <aside
            aria-label={tStaff('setup.brand.preview')}
            className="flex flex-col items-center gap-3 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-4 lg:row-start-1 lg:w-72"
          >
            <p className="text-small font-semibold text-ink">{tStaff('setup.brand.preview')}</p>
            <PhonePreview
              restaurant={{
                name: setup.name,
                subtitle: [setup.cuisine, setup.city].filter(Boolean).join(' · '),
                logo,
              }}
              theme={theme}
              page={setup.page_theme}
            />
          </aside>

          {choice === null ? null : (
            <SetupSection
              title={tStaff('setup.brand.readability')}
              body={
                choice.proposal.adjusted
                  ? tStaff('setup.brand.adjusted')
                  : tStaff('setup.brand.readabilityBody')
              }
            >
              <Readability contrast={choice.proposal.contrast} />
            </SetupSection>
          )}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            {back === undefined ? (
              <Button
                variant="secondary"
                disabled={!live || busy !== null || uploading}
                loading={busy === 'back'}
                onClick={() => void save('back')}
              >
                {tStaff('setup.back')}
              </Button>
            ) : null}
            <Button
              type="submit"
              className="sm:ml-auto"
              loading={busy === 'continue'}
              disabled={!live || busy !== null || uploading}
            >
              {tStaff(
                back !== undefined
                  ? 'settingsPage.about.save'
                  : choice === null
                    ? 'setup.continue'
                    : 'setup.brand.confirm',
              )}
            </Button>
          </div>
        </div>
      </form>
    </SetupFrame>
  );
}

/** The colors to choose from, as radio buttons: each shows the color guests see most of. */
function Swatches({
  label,
  swatches,
  chosen,
  onChoose,
}: {
  label: string;
  swatches: readonly Swatch[];
  chosen: SwatchKey | null;
  onChoose: (key: SwatchKey) => void;
}) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        'grid gap-x-2 gap-y-4 sm:flex sm:gap-x-3',
        swatches.length > 4 ? 'grid-cols-5' : 'grid-cols-4',
      )}
    >
      {swatches.map(({ key, proposal }) => {
        const selected = key === chosen;
        return (
          <label key={key} className="flex cursor-pointer flex-col items-center gap-1.5 sm:w-20">
            <input
              type="radio"
              name={name}
              value={key}
              checked={selected}
              className="peer sr-only"
              onChange={() => {
                onChoose(key);
              }}
            />
            <span
              aria-hidden="true"
              // The restaurant's own color, worked out as it is chosen: no token can hold it.
              style={{
                backgroundColor: proposal.colors.headerBg,
                color: proposal.colors.onHeader,
              }}
              className={cn(
                'flex size-touch items-center justify-center rounded-input ring-line outline-offset-3 peer-focus-visible:focus-ring sm:size-14',
                selected && 'outline-2 outline-ink',
              )}
            >
              {selected ? <Check className="size-6" strokeWidth={3} /> : null}
            </span>
            <span
              className={cn(
                'text-center text-caption',
                selected ? 'font-semibold text-ink' : 'text-muted',
              )}
            >
              {tStaff(`setup.brand.swatches.${key}`)}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** What was checked, and how far apart the text and its color are. */
function Readability({ contrast }: { contrast: ThemeContrast }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-3">
      {CHECKS.map((check) => (
        <li key={check} className="flex items-start gap-2">
          <Check
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-success"
            strokeWidth={3}
          />
          <span className="flex flex-col">
            <span className="text-small font-semibold text-ink">
              {tStaff(`setup.brand.checks.${check}`)}
            </span>
            <span className="text-small text-muted tabular-nums">
              {tStaff('setup.brand.ratio', { ratio: ratioText(contrast[check]) })}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
