'use client';

import { MAX_HALAL_CERTIFIER_LENGTH } from '@tekmadev/abar-shared/constants';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type {
  ManagedRestaurant,
  PairedScreen,
  RestaurantSetup,
  SettingsPage,
} from '@tekmadev/abar-shared/schemas';
import {
  type ReactNode,
  type Ref,
  startTransition,
  type SubmitEvent,
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
} from 'react';

import { PhotoTile } from '@/components/diner/parts';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { ChoiceRow } from '@/components/ui/choice-row';
import { TextButton, textButtonVariants } from '@/components/ui/text-button';
import { Toggle } from '@/components/ui/toggle';
import { usePageLive } from '@/components/ui/typed-before-hydration';
import { track } from '@/lib/analytics/client';
import { dayOrTime } from '@/lib/dashboard/labels';
import {
  saveHalalAction,
  saveOrderingAction,
  setOrderAnyTimeAction,
  setPausedAction,
  signOutScreenAction,
} from '@/lib/dashboard/settings-actions';
import {
  certifierName,
  checkOrdering,
  orderingChanged,
  settingsAnswer,
  type SettingsProblem,
  settingsProblem,
  typedOrdering,
} from '@/lib/dashboard/settings-flow';
import { mediaUrl } from '@/lib/restaurants/labels';

import { ConfirmModal, type Question } from './confirm-modal';
import { DeleteRestaurantModal } from './settings-delete';
import { SetupTextField } from './setup-parts';

/** The parts of the page that change something, each with its own notice. */
type PartKey = 'halal' | 'ordering' | 'testing' | 'screens' | 'closing';
interface Notice {
  part: PartKey;
  tone: 'success' | 'danger';
  text: string;
}

export interface SettingsPageViewProps {
  restaurant: ManagedRestaurant;
  settings: SettingsPage;
  /** Null when the caller stopped running it a moment ago. */
  setup: RestaurantSetup | null;
  hrefs: {
    /** The setup's forms, which change one thing once the restaurant is open. */
    details: string;
    look: string;
    /** The Orders screen on this host, and the dashboard. */
    orders: string;
    dashboard: string;
  };
}

/**
 * C10, its basics: the restaurant's details and look, how guests order, the tablets that show
 * orders, closing for a while and deleting. A test restaurant also has a switch for its hours.
 * `settings` is what the server read; every change reads it again
 * (`lib/dashboard/settings-actions.ts`).
 */
export function SettingsPageView({ restaurant, settings, setup, hrefs }: SettingsPageViewProps) {
  const live = usePageLive();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<PartKey | null>(null);
  const [question, setQuestion] = useState<{ about: Question; open: boolean } | null>(null);
  /** `turn` makes each opening a fresh form. */
  const [deleting, setDeleting] = useState({ open: false, turn: 0 });
  /** The switch moves at once, and back when the change failed. */
  const [anyTime, showAnyTime] = useOptimistic(settings.order_any_time);
  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // What was pressed may be gone, or have moved.
    if (notice !== null) noticeRef.current?.focus();
  }, [notice]);
  const paused = settings.status === 'paused';
  const closingRef = useRef<HTMLElement>(null);
  const wasPaused = useRef(paused);
  useEffect(() => {
    if (paused && !wasPaused.current) closingRef.current?.focus();
    wasPaused.current = paused;
  }, [paused]);

  const failed = (part: PartKey, problem: SettingsProblem) => {
    setNotice({ part, tone: 'danger', text: settingsProblem(problem, restaurant.name) });
  };
  const ask = (about: Question) => {
    setNotice(null);
    setQuestion({ about, open: true });
  };
  const answered = () => {
    setQuestion((last) => (last === null ? null : { ...last, open: false }));
  };

  const setPaused = async (paused: boolean) => {
    if (busy !== null) return;
    setBusy('closing');
    const result = await settingsAnswer(setPausedAction(restaurant.id, paused));
    setBusy(null);
    answered();
    if (!result.ok) {
      failed('closing', result.error);
      return;
    }
    track(paused ? 'restaurant_paused' : 'restaurant_resumed', { restaurant: restaurant.slug });
    // Closed needs no notice: the part itself says so, at the top of the page.
    if (paused) return;
    setNotice({
      part: 'closing',
      tone: 'success',
      text: tStaff('settingsPage.closing.opened'),
    });
  };
  const switchAnyTime = (on: boolean) => {
    if (busy !== null) return;
    setBusy('testing');
    setNotice(null);
    startTransition(async () => {
      showAnyTime(on);
      const result = await settingsAnswer(setOrderAnyTimeAction(restaurant.id, on));
      setBusy(null);
      if (!result.ok) failed('testing', result.error);
    });
  };
  const signOut = async (screen: PairedScreen) => {
    if (busy !== null) return;
    setBusy('screens');
    const result = await settingsAnswer(signOutScreenAction(screen.id));
    setBusy(null);
    answered();
    if (!result.ok) {
      failed('screens', result.error);
      return;
    }
    track('screen_signed_out', { restaurant: restaurant.slug });
    setNotice({
      part: 'screens',
      tone: 'success',
      text: tStaff('settingsPage.screens.signedOut', { screen: screen.label }),
    });
  };

  const noticeOf = (part: PartKey) =>
    notice?.part !== part ? null : (
      <div ref={noticeRef} tabIndex={-1} className="focus-visible:outline-none">
        <Banner
          tone={notice.tone}
          title={notice.text}
          onDismiss={() => {
            setNotice(null);
          }}
        />
      </div>
    );

  const closing =
    settings.status === 'draft' ? null : (
      <Part
        ref={closingRef}
        title={tStaff(paused ? 'settingsPage.closing.closedTitle' : 'settingsPage.closing.title')}
      >
        {noticeOf('closing')}
        <p className="max-w-prose text-body text-pretty text-ink">
          {tStaff(paused ? 'settingsPage.closing.closedBody' : 'settingsPage.closing.body')}
        </p>
        {paused ? (
          <Button
            size="sm"
            loading={busy === 'closing'}
            disabled={!live || busy !== null}
            className="self-start"
            onClick={() => {
              setNotice(null);
              void setPaused(false);
            }}
          >
            {tStaff('settingsPage.closing.openAgain')}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            disabled={!live || busy !== null}
            className="self-start"
            onClick={() => {
              ask({
                title: tStaff('settingsPage.closing.question.title', {
                  restaurant: restaurant.name,
                }),
                body: tStaff('settingsPage.closing.question.body'),
                confirm: tStaff('settingsPage.closing.action'),
                cancel: tStaff('settingsPage.closing.question.stay'),
                onConfirm: () => void setPaused(true),
              });
            }}
          >
            {tStaff('settingsPage.closing.action')}
          </Button>
        )}
      </Part>
    );

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <h1 className="font-heading text-h1 text-ink">{tStaff('settingsPage.title')}</h1>
      <div className="flex flex-col divide-y divide-line rounded-card bg-surface ring-line">
        {/* Closed for now comes first: opening again is what someone is here for. */}
        {paused ? closing : null}
        {setup === null ? null : <About setup={setup} hrefs={hrefs} />}
        {/* A database from before the switch says nothing about it. */}
        {settings.halal === null ? null : (
          <Part title={tStaff('settingsPage.halal.title')}>
            {noticeOf('halal')}
            <Halal
              restaurant={restaurant}
              halal={settings.halal}
              live={live}
              busy={busy === 'halal'}
              onBusy={(next) => {
                setNotice(null);
                setBusy(next ? 'halal' : null);
              }}
              onSaved={(on) => {
                setNotice({
                  part: 'halal',
                  tone: 'success',
                  text: tStaff(on ? 'settingsPage.halal.saved' : 'settingsPage.halal.removed'),
                });
              }}
              onFailed={(problem) => {
                failed('halal', problem);
              }}
            />
          </Part>
        )}
        <Part title={tStaff('settingsPage.ordering.title')}>
          {noticeOf('ordering')}
          <Ordering
            settings={settings}
            restaurant={restaurant}
            live={live}
            busy={busy === 'ordering'}
            onBusy={(next) => {
              setBusy(next ? 'ordering' : null);
            }}
            onSaved={() => {
              setNotice({
                part: 'ordering',
                tone: 'success',
                text: tStaff('settingsPage.ordering.saved'),
              });
            }}
            onFailed={(problem) => {
              failed('ordering', problem);
            }}
          />
        </Part>
        {anyTime === null ? null : (
          <Part title={tStaff('settingsPage.testing.title')}>
            {noticeOf('testing')}
            <Toggle
              label={tStaff('settingsPage.testing.anyTime')}
              description={tStaff('settingsPage.testing.anyTimeBody')}
              checked={anyTime}
              disabled={!live}
              onCheckedChange={switchAnyTime}
            />
          </Part>
        )}
        <Part title={tStaff('settingsPage.screens.title')}>
          {noticeOf('screens')}
          <Screens
            settings={settings}
            orders={hrefs.orders}
            disabled={!live || busy !== null}
            onSignOut={(screen) => {
              ask({
                title: tStaff('settingsPage.screens.question.title', { screen: screen.label }),
                body: tStaff('settingsPage.screens.question.body'),
                confirm: tStaff('settingsPage.screens.signOut'),
                onConfirm: () => void signOut(screen),
              });
            }}
          />
        </Part>
        <Part title={tStaff('settingsPage.agree.title')}>
          <p className="max-w-prose text-body text-pretty text-ink">
            {tStaff('settingsPage.agree.body')}
          </p>
          <blockquote className="max-w-prose rounded-input bg-sunken px-4 py-3 text-small text-pretty wrap-anywhere text-ink">
            {t('consent.promo', { restaurant: restaurant.name })}
          </blockquote>
        </Part>
        {paused ? null : closing}
        {restaurant.role === 'owner' ? (
          <Part title={tStaff('settingsPage.remove.title')}>
            <p className="max-w-prose text-body text-pretty text-ink">
              {tStaff('settingsPage.remove.body')}
            </p>
            <Button
              size="sm"
              variant="secondary"
              disabled={!live || busy !== null}
              className="self-start text-danger"
              onClick={() => {
                setNotice(null);
                setDeleting((last) => ({ open: true, turn: last.turn + 1 }));
              }}
            >
              {tStaff('settingsPage.remove.action')}
            </Button>
          </Part>
        ) : null}
      </div>

      <ConfirmModal
        question={question?.about ?? null}
        open={question?.open ?? false}
        busy={busy !== null}
        onClose={answered}
      />
      <DeleteRestaurantModal
        key={deleting.turn}
        open={deleting.open}
        restaurant={restaurant}
        settings={settings}
        dashboard={hrefs.dashboard}
        onClose={() => {
          setDeleting((last) => ({ ...last, open: false }));
        }}
      />
    </div>
  );
}

/** One setting: its name at the side on a computer, above it on a phone, as on the home page. */
function Part({
  ref,
  title,
  children,
}: {
  /** To bring someone to the part once it is drawn elsewhere. */
  ref?: Ref<HTMLElement>;
  title: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      ref={ref}
      tabIndex={ref === undefined ? undefined : -1}
      aria-labelledby={id}
      className="flex flex-col gap-3 p-5 focus-visible:outline-none md:grid md:grid-cols-[11rem_minmax(0,1fr)] md:gap-6 md:py-6"
    >
      <h2 id={id} className="font-heading text-h3 text-balance text-ink">
        {title}
      </h2>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </section>
  );
}

/** What guests see of the restaurant, with the way to change it. */
function About({
  setup,
  hrefs,
}: {
  setup: RestaurantSetup;
  hrefs: Pick<SettingsPageViewProps['hrefs'], 'details' | 'look'>;
}) {
  const logo = mediaUrl(setup.logo_path, 'logo');
  const colors = setup.theme?.colors ?? null;
  return (
    <Part title={tStaff('settingsPage.about.title')}>
      <ul className="-my-3 flex flex-col divide-y divide-line">
        <AboutRow what={tStaff('settingsPage.about.details')} href={hrefs.details}>
          <span className="text-body wrap-anywhere text-ink">
            {[setup.name, setup.address_line1, setup.city].filter(Boolean).join(' · ')}
          </span>
        </AboutRow>
        <AboutRow what={tStaff('settingsPage.about.look')} href={hrefs.look}>
          <span className="flex min-h-11 flex-wrap items-center gap-2">
            {logo === null ? null : (
              <PhotoTile
                src={logo}
                className="size-11 rounded-logo border border-line bg-surface"
              />
            )}
            {colors === null ? (
              <span className="text-body text-ink">{tStaff('settingsPage.about.noColors')}</span>
            ) : (
              [colors.headerBg, colors.primary]
                .filter((color, at, all) => all.indexOf(color) === at)
                .map((color) => (
                  <span
                    key={color}
                    aria-hidden="true"
                    // The restaurant's own color: no token can hold it.
                    style={{ backgroundColor: color }}
                    className="size-8 rounded-pill ring-line"
                  />
                ))
            )}
          </span>
        </AboutRow>
      </ul>
    </Part>
  );
}

function AboutRow({ what, href, children }: { what: string; href: string; children: ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-small text-muted">{what}</span>
        {children}
      </div>
      <a
        href={href}
        aria-label={tStaff('settingsPage.about.changeNamed', { what })}
        className={textButtonVariants({ size: 'touch', className: 'shrink-0' })}
      >
        {tStaff('settingsPage.about.change')}
      </a>
    </li>
  );
}

/**
 * "Our whole menu is halal". Guests see it only with who certified it, so switching it on asks for
 * the name first, and nothing is said until that is saved. Switching it off counts at once.
 */
function Halal({
  restaurant,
  halal,
  live,
  busy,
  onBusy,
  onSaved,
  onFailed,
}: {
  restaurant: ManagedRestaurant;
  halal: NonNullable<SettingsPage['halal']>;
  live: boolean;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onSaved: (on: boolean) => void;
  onFailed: (problem: SettingsProblem) => void;
}) {
  const said = halal.certified_by;
  const [on, setOn] = useState(said !== null);
  const [typed, setTyped] = useState(said ?? '');
  const [wrong, setWrong] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  const save = async (certifiedBy: string | null) => {
    if (busy) return;
    onBusy(true);
    const result = await settingsAnswer(saveHalalAction(restaurant.id, certifiedBy));
    onBusy(false);
    if (!result.ok) {
      setOn(true);
      onFailed(result.error);
      return;
    }
    const saved = result.settings.halal?.certified_by ?? null;
    setOn(saved !== null);
    // Taken back, the name stays in the field for the next time it is switched on.
    if (saved !== null) setTyped(saved);
    if ((saved === null) !== (said === null)) {
      track('halal_changed', { restaurant: restaurant.slug, on: saved !== null });
    }
    onSaved(saved !== null);
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        const name = certifierName(typed);
        setWrong(name.length < 2);
        if (name.length < 2) nameRef.current?.focus();
        else void save(name);
      }}
    >
      <Toggle
        label={tStaff('settingsPage.halal.whole')}
        description={tStaff('settingsPage.halal.wholeBody')}
        checked={on}
        disabled={!live}
        onCheckedChange={(next) => {
          if (busy) return;
          setOn(next);
          setWrong(false);
          if (!next && said !== null) void save(null);
        }}
      />
      {on ? (
        <>
          <div className="max-w-md">
            <SetupTextField
              ref={nameRef}
              label={tStaff('settingsPage.halal.certifier')}
              hint={tStaff('settingsPage.halal.certifierHint')}
              value={typed}
              autoComplete="off"
              maxLength={MAX_HALAL_CERTIFIER_LENGTH}
              error={wrong ? tStaff('settingsPage.errors.certifier') : undefined}
              onValueChange={(name) => {
                setTyped(name);
                setWrong(false);
              }}
            />
          </div>
          {halal.dishes_to_check.length === 0 ? null : (
            <Banner
              tone="warning"
              title={tStaff('settingsPage.halal.check', {
                dishes: halal.dishes_to_check.join(', '),
              })}
            />
          )}
          {said !== null && certifierName(typed) === said ? null : (
            <Button type="submit" size="sm" loading={busy} disabled={!live} className="self-start">
              {tStaff('settingsPage.halal.save')}
            </Button>
          )}
        </>
      ) : null}
    </form>
  );
}

/** Through Abar, or only the menu and the rewards with a link. "Save" is there once it differs. */
function Ordering({
  restaurant,
  settings,
  live,
  busy,
  onBusy,
  onSaved,
  onFailed,
}: {
  restaurant: ManagedRestaurant;
  settings: SettingsPage;
  live: boolean;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onSaved: () => void;
  onFailed: (problem: SettingsProblem) => void;
}) {
  const name = useId();
  const [typed, setTyped] = useState(() => typedOrdering(settings));
  const [wrong, setWrong] = useState(false);
  const linkRef = useRef<HTMLInputElement>(null);

  const save = async () => {
    if (busy) return;
    const input = checkOrdering(typed, settings.can_take_orders);
    setWrong(input === null);
    if (input === null) {
      linkRef.current?.focus();
      return;
    }
    onBusy(true);
    const result = await settingsAnswer(saveOrderingAction(restaurant.id, input));
    onBusy(false);
    if (!result.ok) {
      onFailed(result.error);
      return;
    }
    setTyped(typedOrdering(result.settings));
    track('ordering_changed', { restaurant: restaurant.slug, takes_orders: input.takes_orders });
    onSaved();
  };
  const choose = (takesOrders: boolean) => {
    setTyped((last) => ({ ...last, takesOrders }));
    setWrong(false);
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        void save();
      }}
    >
      {settings.can_take_orders ? (
        <div role="radiogroup" aria-label={tStaff('settingsPage.ordering.title')} className="-my-2">
          <ChoiceRow
            type="radio"
            name={name}
            label={tStaff('settingsPage.ordering.abar')}
            description={tStaff('settingsPage.ordering.abarBody')}
            checked={typed.takesOrders}
            waiting={!live || busy}
            onCheckedChange={() => {
              choose(true);
            }}
          />
          <ChoiceRow
            type="radio"
            divider
            name={name}
            label={tStaff('settingsPage.ordering.elsewhere')}
            description={tStaff('settingsPage.ordering.elsewhereBody')}
            checked={!typed.takesOrders}
            waiting={!live || busy}
            onCheckedChange={() => {
              choose(false);
            }}
          />
        </div>
      ) : (
        <p className="text-body text-pretty text-ink">{tStaff('canada.noOrdersYet')}</p>
      )}
      {typed.takesOrders ? null : (
        <div className="max-w-md">
          <SetupTextField
            ref={linkRef}
            optional={!settings.can_take_orders}
            label={tStaff('settingsPage.ordering.link')}
            hint={tStaff('settingsPage.ordering.linkHint')}
            value={typed.link}
            inputMode="url"
            autoComplete="off"
            maxLength={500}
            error={wrong ? tStaff('settingsPage.errors.link') : undefined}
            onValueChange={(link) => {
              setTyped((last) => ({ ...last, link }));
              setWrong(false);
            }}
          />
        </div>
      )}
      {orderingChanged(typed, settings) ? (
        <Button type="submit" size="sm" loading={busy} disabled={!live} className="self-start">
          {tStaff('settingsPage.ordering.save')}
        </Button>
      ) : null}
    </form>
  );
}

/** The tablets that show orders, each with a way to sign it out from afar. */
function Screens({
  settings,
  orders,
  disabled,
  onSignOut,
}: {
  settings: SettingsPage;
  orders: string;
  disabled: boolean;
  onSignOut: (screen: PairedScreen) => void;
}) {
  if (settings.screens.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <p className="text-body text-ink">{tStaff('settingsPage.screens.none')}</p>
        <a href={orders} className={textButtonVariants({ size: 'touch' })}>
          {tStaff('settingsPage.screens.setUp')}
        </a>
      </div>
    );
  }
  const now = new Date(settings.server_time);
  return (
    <ul className="-my-3 flex flex-col divide-y divide-line">
      {settings.screens.map((screen) => (
        <li key={screen.id} className="flex items-center justify-between gap-4 py-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body wrap-anywhere text-ink">{screen.label}</span>
            <span className="text-small text-muted tabular-nums">
              {tStaff('settingsPage.screens.lastUsed', {
                when: dayOrTime(screen.last_seen_at ?? screen.paired_at, settings.timezone, now),
              })}
            </span>
          </div>
          <TextButton
            size="touch"
            className="shrink-0"
            disabled={disabled}
            aria-label={tStaff('settingsPage.screens.signOutNamed', { screen: screen.label })}
            onClick={() => {
              onSignOut(screen);
            }}
          >
            {tStaff('settingsPage.screens.signOut')}
          </TextButton>
        </li>
      ))}
    </ul>
  );
}
