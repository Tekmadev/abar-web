'use client';

// Dev-only page (never on production, see lib/dev-pages.ts). Its demo labels are not
// product copy, so they live here instead of in packages/shared/src/copy. The components
// themselves take all user-facing text from the copy module or from props.

import { leadConsentWording } from '@tekmadev/abar-shared/consent';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { DEMO_THEME_IDS, type DemoThemeId, demoThemes } from '@tekmadev/abar-shared/theme';
import { colors } from '@tekmadev/abar-shared/tokens';
import {
  ChefHat,
  CircleCheck,
  Clock,
  Gift,
  Inbox,
  Leaf,
  MessageCircleQuestion,
  Plus,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { AbarLogo } from '@/components/brand/abar-logo';
import { BrandLoader } from '@/components/brand/brand-loader';
import { TableSunArt } from '@/components/brand/table-sun-art';
import { LeadFormView, type LeadFormViewState } from '@/components/leads/lead-form-view';
import { ThemeScope } from '@/components/theme/theme-scope';
import { Banner } from '@/components/ui/banner';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { ChoiceRow } from '@/components/ui/choice-row';
import { CodeInput } from '@/components/ui/code-input';
import { EmptyState } from '@/components/ui/empty-state';
import { GoogleButton } from '@/components/ui/google-button';
import { Modal, ModalClose } from '@/components/ui/modal';
import { MoneyInput } from '@/components/ui/money-input';
import { NativeSelect } from '@/components/ui/native-select';
import { PhoneInput } from '@/components/ui/phone-input';
import { Progress } from '@/components/ui/progress';
import { QuantityStepper } from '@/components/ui/quantity-stepper';
import { SearchInput } from '@/components/ui/search-input';
import { SelectInput } from '@/components/ui/select-input';
import { Sheet, SheetClose } from '@/components/ui/sheet';
import { Skeleton, SkeletonGroup, SkeletonText } from '@/components/ui/skeleton';
import { Stepper } from '@/components/ui/stepper';
import { Tag } from '@/components/ui/tag';
import { TextArea } from '@/components/ui/text-area';
import { TextButton } from '@/components/ui/text-button';
import { TextInput } from '@/components/ui/text-input';
import { TimeInput } from '@/components/ui/time-input';
import { useToast } from '@/components/ui/toast';
import { Toggle } from '@/components/ui/toggle';
import { track } from '@/lib/analytics/client';
import { cn } from '@/lib/cn';
import { leadFormText } from '@/lib/leads/text';

import { EXAMPLE_BUSINESS } from '../example-business';
import { OrdersSection } from './orders-section';
import { RedeemSection } from './redeem-section';
import { WelcomeSection } from './welcome-section';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="flex scroll-mt-48 flex-col gap-4 border-t border-line pt-8"
    >
      <h2 id={`${id}-title`} className="font-heading text-h2 text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Row({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-caption text-muted">{label}</p>
      <div className={cn('flex flex-wrap items-center gap-3', className)}>{children}</div>
    </div>
  );
}

function ExampleMoneyInput({ start, error }: { start: string; error?: string }) {
  const [amount, setAmount] = useState(start);
  return (
    <MoneyInput
      label="Bill before tax and tip"
      currency="CAD"
      value={amount}
      onValueChange={setAmount}
      error={error}
    />
  );
}

const STEPS = ['Your restaurant', 'Brand', 'Menu', 'Go live'] as const;

export function Gallery() {
  const [themeId, setThemeId] = useState<DemoThemeId>('abar');
  const theme = demoThemes[themeId];

  return (
    <ThemeScope themeId={themeId} className="min-h-dvh bg-bg">
      <header className="sticky top-0 z-30 flex flex-col gap-3 bg-header-bg px-screen py-4 text-on-header shadow-float">
        <h1 className="font-heading text-h1">Components</h1>
        <div role="group" aria-label="Theme" className="flex flex-wrap gap-2">
          {DEMO_THEME_IDS.map((id) => (
            <Chip
              key={id}
              selected={id === themeId}
              onClick={() => {
                setThemeId(id);
                track('dev_gallery_theme_changed', { theme: id });
              }}
            >
              {demoThemes[id].name}
            </Chip>
          ))}
        </div>
      </header>

      <main id="main" className="mx-auto flex max-w-3xl flex-col gap-10 px-screen py-8">
        <p className="text-body text-muted">
          Theme: <span className="font-semibold text-ink">{theme.name}</span>. Only colors change
          between themes: the five theme colors, and the whole page for a theme with its own page
          colors. Layout and type stay the same.
        </p>

        <BrandSection />
        <ButtonsSection />
        <InputsSection />
        <SelectionSection />
        <MenuControlsSection />
        <ChipsAndTagsSection />
        <CardsSection />
        <OverlaysSection />
        <FeedbackSection />
        <LeadFormSection />
        <WelcomeSection Section={Section} />
        <OrdersSection Section={Section} />
        <RedeemSection Section={Section} />
        <ProgressSection />
        <TypographySection />
        <AllThemesSection />
      </main>
    </ThemeScope>
  );
}

function ButtonsSection() {
  return (
    <Section id="buttons" title="Buttons">
      {(['primary', 'secondary', 'tertiary', 'destructive', 'success', 'ink'] as const).map(
        (variant) => (
          <Row key={variant} label={variant}>
            <Button variant={variant}>Get my reward</Button>
            <Button variant={variant} disabled>
              Disabled
            </Button>
            <Button variant={variant} loading>
              Saving
            </Button>
          </Row>
        ),
      )}
      <Row label="sizes">
        <Button size="sm">Small</Button>
        <Button size="md">Medium</Button>
        <Button size="lg">Large CTA</Button>
      </Row>
      <Row label="full width with icon">
        <Button fullWidth size="lg" leadingIcon={<Plus aria-hidden="true" className="size-5" />}>
          Add to order
        </Button>
      </Row>
      <Row label="words (TextButton): inline in a sentence, and standing alone">
        <p className="text-small text-muted">
          Signed in as Sam <TextButton>Not you? Sign out</TextButton>
        </p>
        <TextButton size="touch">Send a new code</TextButton>
        <TextButton size="touch" disabled>
          Change number
        </TextButton>
      </Row>
      <Row label="icon buttons">
        <IconButton label="Close" icon={<X />} variant="quiet" />
        <IconButton label="Add" icon={<Plus />} />
        <IconButton label="Add" icon={<Plus />} variant="surface" />
        <IconButton label="Add" icon={<Plus />} variant="primary" />
        <IconButton label="Delete" icon={<Trash2 />} variant="surface" disabled />
      </Row>
      <Row label="as a link">
        <Button asChild variant="secondary">
          <a href="#buttons">Jump to buttons</a>
        </Button>
      </Row>
      <Row label="Google sign-in (Google's mark, unchanged)">
        <GoogleButton href="#buttons">Continue with Google</GoogleButton>
        <GoogleButton href="#buttons" fullWidth>
          Continue with Google
        </GoogleButton>
      </Row>
    </Section>
  );
}

function InputsSection() {
  const [phone, setPhone] = useState('4165550182');
  return (
    <Section id="inputs" title="Inputs">
      <div className="grid gap-6 sm:grid-cols-2">
        <TextInput label={t('fields.firstName')} placeholder="Mary" autoComplete="given-name" />
        <TextInput label={t('fields.firstName')} defaultValue="Mary" />
        <TextInput label={t('fields.firstName')} error={t('errors.required')} />
        <TextInput label="Birthday" optional hint="We'll send a treat on the day." />
        <ExampleMoneyInput start="" />
        <ExampleMoneyInput start="64.95" />
        <ExampleMoneyInput start="6000" error="Enter a bill of up to $5,000." />
        <TextInput label={t('fields.firstName')} defaultValue="Mary" disabled />
        <TextArea
          label={t('cart.notesLabel')}
          placeholder={t('cart.notesPlaceholder')}
          hint={t('cart.allergyHint')}
          optional
        />
        <TextArea label={t('cart.notesLabel')} defaultValue="No onions, extra spicy please." />
        <TextArea label={t('cart.notesLabel')} error={t('errors.required')} />
        <TextArea label={t('cart.notesLabel')} defaultValue="No onions." disabled />
        <PhoneInput
          hint={t('fields.mobileNumberHint')}
          value={phone}
          onValueChange={(digits) => {
            setPhone(digits);
          }}
        />
        <PhoneInput error="That number looks too short." defaultValue="416555" />
        <PhoneInput disabled defaultValue="4165550182" />
        <CodeInput />
        <CodeInput defaultValue="482" />
        <CodeInput
          defaultValue="482913"
          error="That code didn't work. Try again or get a new one."
        />
        <CodeInput hint={null} />
        <label className="flex flex-col gap-1 text-small text-muted">
          {t('welcome.birthdayMonth')}
          <NativeSelect defaultValue="">
            <option value="" />
            <option value="1">January</option>
            <option value="2">February</option>
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-small text-muted">
          {t('welcome.birthdayDay')}
          <NativeSelect defaultValue="3" aria-invalid disabled={false}>
            <option value="3">3</option>
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-small text-muted">
          {t('welcome.birthdayDay')}
          <NativeSelect defaultValue="" disabled>
            <option value="" />
          </NativeSelect>
        </label>
        <SelectInput label={tStaff('setup.basics.region')} defaultValue="">
          <option value="" disabled>
            {tStaff('setup.basics.pickRegion')}
          </option>
          <option value="ON">{tStaff('canada.regions.ON')}</option>
        </SelectInput>
        <SelectInput
          label={tStaff('setup.basics.region')}
          error={tStaff('setup.errors.region')}
          defaultValue=""
        >
          <option value="" disabled>
            {tStaff('setup.basics.pickRegion')}
          </option>
        </SelectInput>
        <div className="flex gap-2">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-small text-muted">
            {tStaff('menuPage.section.from')}
            <TimeInput defaultValue="16:00" />
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-small text-muted">
            {tStaff('menuPage.section.to')}
            <TimeInput defaultValue="" aria-invalid />
          </label>
        </div>
        <SearchInput label={t('fields.searchMenu')} />
        <SearchInput label={t('fields.searchMenu')} defaultValue="gluten free" />
      </div>
    </Section>
  );
}

function SelectionSection() {
  return (
    <Section id="selection" title="Checkbox and toggle">
      <div className="grid gap-4 sm:grid-cols-2">
        <Checkbox label="Unchecked" />
        <Checkbox label="Checked" defaultChecked />
        <Checkbox label="Indeterminate" checked="indeterminate" />
        <Checkbox label="Disabled" disabled />
        <Checkbox
          card
          className="sm:col-span-2"
          label="Yes, send me Bella Casa offers and reminders by push or text, about 4 a month."
          description="Message and data rates may apply. Reply STOP to opt out anytime."
        />
        <Toggle label="Birthday offer" />
        <Toggle label="Win-back message" defaultChecked />
        <Toggle label="Review request" description="Sent 2 hours after the visit." defaultChecked />
        <Toggle label="Disabled" disabled />
      </div>
    </Section>
  );
}

function MenuControlsSection() {
  const [quantity, setQuantity] = useState(0);
  const [inSheet, setInSheet] = useState(1);
  const [crust, setCrust] = useState('classic');
  const [toppings, setToppings] = useState<string[]>(['basil']);
  const toggleTopping = (id: string) => {
    setToppings((current) =>
      current.includes(id) ? current.filter((topping) => topping !== id) : [...current, id],
    );
  };
  return (
    <Section id="menu-controls" title="Quantity and dish choices">
      <Row label="Quantity on a menu row: 0 is one “+”, 1 removes with the bin">
        <QuantityStepper itemName="Tiramisu" quantity={quantity} onChange={setQuantity} max={20} />
        <QuantityStepper itemName="Cannoli" quantity={1} onChange={() => undefined} max={20} />
        <QuantityStepper itemName="Espresso" quantity={20} onChange={() => undefined} max={20} />
        <QuantityStepper
          itemName="Panna cotta"
          quantity={0}
          onChange={() => undefined}
          max={20}
          disabled
        />
      </Row>
      <Row label="Quantity in the dish sheet: quiet, never under 1">
        <QuantityStepper
          itemName="Margherita"
          quantity={inSheet}
          onChange={setInSheet}
          min={1}
          max={20}
          tone="quiet"
        />
        <QuantityStepper
          itemName="Diavola"
          quantity={20}
          onChange={() => undefined}
          min={1}
          max={20}
          tone="quiet"
        />
      </Row>
      <fieldset className="flex flex-col">
        <legend className="pb-1 font-heading text-h3 text-ink">Choose a crust</legend>
        <ChoiceRow
          type="radio"
          name="gallery-crust"
          label="Classic"
          checked={crust === 'classic'}
          onCheckedChange={() => {
            setCrust('classic');
          }}
        />
        <ChoiceRow
          type="radio"
          name="gallery-crust"
          label="Gluten-free crust"
          detail="+$4.00"
          checked={crust === 'gluten-free'}
          onCheckedChange={() => {
            setCrust('gluten-free');
          }}
          divider
        />
      </fieldset>
      <fieldset className="flex flex-col">
        <legend className="pb-1 font-heading text-h3 text-ink">Extra toppings</legend>
        <ChoiceRow
          type="checkbox"
          name="gallery-toppings"
          label="Fresh basil"
          detail="+$1.00"
          checked={toppings.includes('basil')}
          onCheckedChange={() => {
            toggleTopping('basil');
          }}
        />
        <ChoiceRow
          type="checkbox"
          name="gallery-toppings"
          label="Mushrooms"
          detail="+$2.00"
          checked={toppings.includes('mushrooms')}
          onCheckedChange={() => {
            toggleTopping('mushrooms');
          }}
          divider
        />
        <ChoiceRow
          type="checkbox"
          name="gallery-toppings"
          label="Black olives"
          detail="+$2.00"
          description="Not available"
          checked={false}
          disabled
          onCheckedChange={() => undefined}
          divider
        />
      </fieldset>
    </Section>
  );
}

function ChipsAndTagsSection() {
  const [selected, setSelected] = useState<string[]>(['Vegetarian']);
  const filters = ['Vegetarian', 'Gluten-free', 'Spicy', 'Kids'];
  return (
    <Section id="chips-tags" title="Chips and tags">
      <Row label="chips">
        {filters.map((filter) => (
          <Chip
            key={filter}
            selected={selected.includes(filter)}
            onClick={() => {
              setSelected((current) =>
                current.includes(filter)
                  ? current.filter((item) => item !== filter)
                  : [...current, filter],
              );
            }}
          >
            {filter}
          </Chip>
        ))}
        <Chip icon={<Utensils aria-hidden="true" />}>With icon</Chip>
        <Chip disabled>Disabled</Chip>
      </Row>
      <Row label="chips, compact">
        <div className="grid w-full max-w-sm grid-cols-7 gap-1.5">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, index) => (
            <Chip key={day} compact selected={index > 4}>
              {day}
            </Chip>
          ))}
        </div>
      </Row>
      <Row label="tags">
        <Tag variant="diet" icon={<Leaf />}>
          Vegan
        </Tag>
        <Tag variant="deal" icon={<Gift />}>
          2 for 1
        </Tag>
        <Tag variant="ask" icon={<MessageCircleQuestion />}>
          {t('safety.askStaff')}
        </Tag>
        <Tag variant="neutral">Neutral</Tag>
        <Tag variant="primary">Primary</Tag>
        <Tag variant="danger">Sold out</Tag>
        <Tag variant="pending" icon={<ChefHat />}>
          Preparing
        </Tag>
      </Row>
      <Row label="order status (icon and label)">
        <Tag variant="primary" icon={<Inbox />}>
          {t('order.status.received')}
        </Tag>
        <Tag variant="neutral" icon={<ChefHat />}>
          {t('order.status.preparing')}
        </Tag>
        <Tag variant="success" icon={<CircleCheck />}>
          {t('order.status.ready')}
        </Tag>
        <Tag variant="neutral" icon={<Clock />}>
          {t('order.status.served')}
        </Tag>
      </Row>
    </Section>
  );
}

function CardsSection() {
  return (
    <Section id="cards" title="Cards">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="font-heading text-h3">Outline</p>
          <p className="text-small text-muted">Default card.</p>
        </Card>
        <Card variant="raised">
          <p className="font-heading text-h3">Raised</p>
          <p className="text-small text-muted">Floating content.</p>
        </Card>
        <Card variant="sunken">
          <p className="font-heading text-h3">Sunken</p>
          <p className="text-small text-muted">Quiet grouping.</p>
        </Card>
        <Card asChild interactive className="sm:col-span-3">
          <a href="#cards" className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-input bg-primary-soft text-ink">
              <Gift aria-hidden="true" className="size-5" />
            </span>
            <span className="flex flex-col">
              <span className="font-semibold">Free appetizer</span>
              <span className="text-small text-muted">
                Interactive card: the whole card is the link.
              </span>
            </span>
          </a>
        </Card>
      </div>
    </Section>
  );
}

function OverlaysSection() {
  return (
    <Section id="overlays" title="Sheet and modal">
      <Row label="open one">
        <Sheet
          trigger={<Button variant="secondary">Open sheet</Button>}
          title="Margherita"
          description="Tomato, mozzarella, basil."
          footer={
            <SheetClose asChild>
              <Button fullWidth size="lg">
                Add to order
              </Button>
            </SheetClose>
          }
        >
          <div className="flex flex-col gap-3">
            <Tag variant="ask" icon={<MessageCircleQuestion />}>
              {t('safety.askStaff')}
            </Tag>
            <p className="text-small text-muted">{t('safety.allergenDisclaimer')}</p>
          </div>
        </Sheet>
        <Modal
          trigger={<Button variant="secondary">Open modal</Button>}
          title="Pause this offer?"
          description="Guests won't see it until you turn it back on."
          actions={
            <>
              <ModalClose asChild>
                <Button variant="secondary">{t('common.cancel')}</Button>
              </ModalClose>
              <ModalClose asChild>
                <Button variant="destructive">Pause offer</Button>
              </ModalClose>
            </>
          }
        />
      </Row>
    </Section>
  );
}

function FeedbackSection() {
  const { toast } = useToast();
  const [showBanner, setShowBanner] = useState(true);
  return (
    <Section id="feedback" title="Toast, banner, skeleton and empty state">
      <Row label="toasts">
        <Button variant="secondary" onClick={() => toast({ title: 'Saved', tone: 'success' })}>
          Success toast
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            toast({
              title: t('errors.generic'),
              tone: 'danger',
              description: 'We kept your changes.',
            })
          }
        >
          Error toast
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            toast({
              title: 'Item removed',
              action: {
                label: t('common.undo'),
                altText: 'Undo removing the item',
                onAction: () => undefined,
              },
            })
          }
        >
          Undo toast
        </Button>
      </Row>
      <div className="flex flex-col gap-3">
        <Banner tone="info" title={t('errors.offline')} />
        <Banner tone="success" title={t('connection.backOnline')} />
        <Banner
          tone="warning"
          title="Your menu has 3 items to check"
          action={<Button size="sm">Review</Button>}
        >
          We weren&apos;t sure about the allergens on these items.
        </Banner>
        {showBanner ? (
          <Banner
            tone="danger"
            title={t('errors.generic')}
            onDismiss={() => {
              setShowBanner(false);
            }}
          />
        ) : null}
      </div>
      <Row label="skeleton" className="block">
        <SkeletonGroup className="flex items-center gap-3">
          <Skeleton className="size-16 shrink-0 rounded-thumb" />
          <SkeletonText className="flex-1" lines={3} />
        </SkeletonGroup>
      </Row>
      <Card>
        <EmptyState
          icon={<Gift />}
          title="No rewards yet"
          body={t('empty.rewards')}
          action={<Button variant="secondary">Find a restaurant</Button>}
        />
      </Card>
    </Section>
  );
}

const EXAMPLE_LEAD_TEXT = leadFormText({ contactEmail: EXAMPLE_BUSINESS.contactEmail });

const EXAMPLE_CONSENT = {
  invite: leadConsentWording('invite', EXAMPLE_BUSINESS).text,
  news: leadConsentWording('news', EXAMPLE_BUSINESS).text,
};

const EXAMPLE_LEAD = {
  restaurantName: 'Bella Casa',
  contactName: 'Mary Example',
  email: 'mary@example',
  phone: '416555',
  city: '',
  acceptTerms: true,
  newsOptIn: true,
};

const LEAD_FORM_STATES: {
  id: string;
  label: string;
  state: LeadFormViewState;
  open?: boolean;
  pending?: boolean;
}[] = [
  { id: 'closed', label: 'Closed (as the page starts)', state: { status: 'idle' } },
  { id: 'idle', label: 'Open, empty', state: { status: 'idle' }, open: true },
  { id: 'pending', label: 'Sending', state: { status: 'idle' }, open: true, pending: true },
  {
    id: 'invalid',
    label: 'Field errors',
    state: {
      status: 'invalid',
      values: { ...EXAMPLE_LEAD, contactName: '', acceptTerms: false },
      fieldErrors: {
        contactName: 'leads.errors.required',
        email: 'leads.errors.email',
        phone: 'leads.errors.phone',
        acceptTerms: 'leads.errors.acceptTerms',
      },
    },
  },
  {
    id: 'rate-limited',
    label: 'Rate limited',
    state: { status: 'rate_limited', values: EXAMPLE_LEAD },
  },
  { id: 'error', label: 'Server error', state: { status: 'error', values: EXAMPLE_LEAD } },
  { id: 'offline', label: 'Offline', state: { status: 'offline' } },
  { id: 'success', label: 'Sent', state: { status: 'success' } },
];

function LeadFormSection() {
  return (
    <Section id="lead-form" title="Restaurant lead form">
      <p className="text-body text-muted">
        The opening-soon page shows this form when ABAR_LEAD_FORM is on, closed behind its button
        until someone opens it; /dev/opening-soon shows it on that page. A result from the server
        shows it open. Business details here are fictional.
      </p>
      {LEAD_FORM_STATES.map(({ id, label, state, open, pending }) => (
        <div key={id} data-testid={`lead-form-${id}`} className="flex flex-col gap-2">
          <p className="text-caption text-muted">{label}</p>
          <div className="rounded-card bg-surface p-6 ring-line">
            <LeadFormView
              idPrefix={`lead-${id}`}
              text={EXAMPLE_LEAD_TEXT}
              consent={EXAMPLE_CONSENT}
              state={state}
              defaultOpen={open}
              pending={pending}
              onSubmit={(event) => {
                event.preventDefault();
              }}
            />
          </div>
        </div>
      ))}
    </Section>
  );
}

function BrandSection() {
  return (
    <Section id="brand" title="Abar brand">
      <p className="text-small text-muted">
        Abar&apos;s own logo and loader (the Table sun). They stay the same in every restaurant
        theme.
      </p>
      <Row label="Logo: sm, md, lg">
        <AbarLogo size="sm" />
        <AbarLogo />
        <AbarLogo size="lg" />
      </Row>
      <Row label="Logo on tomato and on ink">
        <div className="rounded-card bg-brand p-4">
          <AbarLogo tone="dark" />
        </div>
        <div className="rounded-card bg-ink p-4">
          <AbarLogo tone="dark" />
        </div>
      </Row>
      <Row label="Loader: sm, md, lg, and on tomato">
        <BrandLoader size="sm" />
        <BrandLoader />
        <BrandLoader size="lg" label="Finding your table" />
        <div className="rounded-card bg-brand p-3">
          <BrandLoader tone="dark" />
        </div>
      </Row>
      <Row label="Welcome art, once">
        <TableSunArt className="w-40" />
      </Row>
      <p className="text-small text-muted">
        A whole page on its way shows the <a href="/dev/loading">loading screen</a>.
      </p>
    </Section>
  );
}

function ProgressSection() {
  return (
    <Section id="progress" title="Progress and stepper">
      <Progress label="Punch card" value={0} max={5} showValue />
      <Progress label="Punch card" value={3} max={5} showValue />
      <Progress label="Punch card" value={5} max={5} showValue />
      <Progress label={t('a11y.stepOf', { current: 1, total: 2 })} value={1} max={2} size="thin" />
      <Stepper steps={STEPS} current={0} />
      <Stepper steps={STEPS} current={2} />
      <Stepper steps={STEPS} current={2} later={[1]} />
    </Section>
  );
}

function TypographySection() {
  const samples = [
    ['display', 'font-heading text-display'],
    ['h1', 'font-heading text-h1'],
    ['h2', 'font-heading text-h2'],
    ['h3', 'font-heading text-h3'],
    ['body', 'text-body'],
    ['small', 'text-small'],
    ['caption', 'text-caption'],
    ['code', 'font-mono text-code'],
    ['codeLarge', 'font-mono text-code-large'],
  ] as const;
  return (
    <Section id="tokens" title="Type and color tokens">
      <div className="flex flex-col gap-2">
        {samples.map(([name, className]) => (
          <p key={name} className={className}>
            {name === 'code' || name === 'codeLarge' ? 'AB12CD' : `${name}: Welcome back`}
          </p>
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Object.keys(colors).map((name) => (
          <li key={name} className="flex items-center gap-2 text-small">
            <span
              aria-hidden="true"
              className="size-6 shrink-0 rounded-thumb ring-line"
              style={{
                backgroundColor: `var(--abar-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)})`,
              }}
            />
            {name}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function AllThemesSection() {
  return (
    <Section id="all-themes" title="All six themes">
      <div className="grid gap-4 sm:grid-cols-2">
        {DEMO_THEME_IDS.map((id) => (
          <ThemeScope
            key={id}
            themeId={id}
            className="overflow-hidden rounded-card bg-surface ring-line"
          >
            <div className="flex h-14 items-center gap-2.5 bg-header-bg px-4 text-on-header">
              <span
                aria-hidden="true"
                className="flex size-8 items-center justify-center rounded-logo bg-surface font-heading text-h3 text-ink"
              >
                {demoThemes[id].name.charAt(0)}
              </span>
              <span className="font-heading text-h3">{demoThemes[id].name}</span>
            </div>
            <div className="flex flex-col gap-3 p-4">
              <Progress label="Punch card" value={3} max={5} showValue />
              <div className="flex flex-wrap gap-2">
                <Chip selected>Selected</Chip>
                <Tag variant="primary">Primary soft</Tag>
              </div>
              <Button fullWidth>Get my reward</Button>
            </div>
          </ThemeScope>
        ))}
      </div>
    </Section>
  );
}
