# Abar design system

What Abar's screens are made of, as built. `docs/DESIGN_BRIEF.md` says what Abar should feel like and why; this file says how the web does it today, so every new screen starts from the same parts. Values live in the tokens (`packages/shared/src/tokens`), never here: when this file and the tokens differ, the tokens win and this file is out of date.

Written by the first Impeccable design pass (2026-12-16). Keep it current: a change to a token, a kit component or a pattern below updates this file in the same pull request.

## The idea

A restaurant's own page, with Abar quietly underneath. The restaurant's colours carry the header, the gift and the buttons; Abar supplies calm paper, clear type and parts that behave the same on every restaurant's page. Nothing on a diner's screen is decoration: every line is a fact about the food, the gift or what to do next.

Modes (Impeccable): the opening-soon and marketing pages persuade; the menu, gift claim, reward, ordering, dashboard and staff screens are tools (Operate) and use standard layout, navigation and controls; privacy, terms and help are for reading.

## Colour

- **Abar's own pages** use the brand palette (`colors`): warm paper (`bg`), white surfaces (`surface`), a sunken tone for wells (`sunken`), near-black ink (`ink`), a warm grey for secondary text (`muted`) and a hairline (`line`). The brand red (`brand`) is for the main action and the header, never for body text.
- **A restaurant's pages** draw through `ThemeScope` with the restaurant's `theme` (five colours: `primary`, `onPrimary`, `primarySoft`, `headerBg`, `onHeader`) and its `page_theme` (light or dark paper, text and lines). Inside a scope, use the page tokens (`bg-bg`, `text-ink`, `text-muted`, `border-line`, `text-success`), never Abar's fixed colours, so a dark restaurant stays dark.
- **Status colours** come with the scheme: `success` for confirmed diet claims and the add button, `danger` for errors, `reward` for loyalty moments.
- **Codes and QR codes** always sit on Abar's light paper (`ThemeScope theme={defaultTheme}`), whatever the restaurant's scheme: scanners need dark on light.

## Type

Nunito for headings (800, 700), Inter for everything else (400, 500, 600), JetBrains Mono only for reward codes and order numbers. The ramp (`typography`): display 32, h1 26, h2 20, h3 17, body 16, small 14, caption 12. Body text never goes under 16 px and nothing goes under 12 px. Headings balance (`text-balance`), paragraphs wrap prettily (`text-pretty`), prices use tabular figures. Bengali text gets `lang="bn"` and the Noto Sans Bengali fallback.

## Space, shape and depth

- Spacing steps 4, 8, 12, 16, 24, 32 (`space`). Page edges are 16 px (`px-screen`); phone content stops at 430 px (`max-w-phone`).
- Touch targets are at least 48 px (`min-h-touch`, `size-touch`); buttons are 52 or 56 px tall and fully round.
- Radii by role: checkbox 6, logo 10, thumbnail 12, input 14, card 16, sheet and reward card 24, buttons, chips and pills round.
- Depth is rare: `shadow-float` for things that float over the page (the cart bar, the add button), `shadow-sheet` for sheets, `shadow-reward-card` for the gift ticket. Everything else is flat, separated by space or a hairline.

## Motion

Motion explains, confirms or celebrates, and never blocks (`motion`): 120 ms for feedback, 220 ms for a state change, 380 ms for a sheet. Entrances ease out, exits ease in. The one authored moment on the menu is the cart count popping when a dish is added (`animate-pop-in`). Reduced motion swaps movement for nothing, globally.

## The kit (`apps/web/components/ui`)

Every screen is built from the kit, and every kit part shows all its states in the gallery (`/dev/components`). A fix goes into the kit or a token, never into one screen's markup.

- **Button** (`Button`, `buttonVariants`): primary, secondary, tertiary and destructive; sizes sm, md and lg; full width on phones. One primary button per view.
- **TextButton**: an action that reads as words ("Not you? Sign out", "Send a new code", "Change number"). `size="touch"` when it stands alone, so it keeps a 48 px target.
- **IconButton** (`iconButtonVariants`): always labelled; ghost, surface, primary, and `quiet` beside text, such as a bar's close button.
- **GoogleButton**: "Continue with Google" with Google's own four-colour mark, unchanged, as Google's branding rules ask.
- **Fields**: `TextInput`, `TextArea` (grows with the text; notes for the kitchen), `PhoneInput`, `CodeInput` (its hint can be turned off when the heading already says it), `SearchInput`, `NativeSelect` (a real `<select>` with the kit's look, for short lists such as a birthday), `Checkbox`, `ChoiceRow`, `Toggle`.
- **QuantityStepper**: `add` (green, floats on a menu row) and `quiet` (outlined, beside the main button in the dish sheet), so two loud controls never sit side by side.
- **Tag**: a status next to its subject (a table number, Required, "Not served right now"). Never a label above a heading.
- **Feedback**: `Banner`, `Toast` (for things that happen out of view, such as "Link copied"), `EmptyState`, `Skeleton`, `Spinner`, `Progress`.
- **Overlays**: `Sheet` for tasks on a phone, `Modal` only when a choice must interrupt.

The brand mark shows only through `AbarLogo`, `BrandLoader` and `TableSunArt` (`components/brand`).

## Patterns

- **A dish as words, not tags.** A menu row is name, description, then one line: price, a badge ("Chef's pick"), confirmed diet claims in the success colour, spice, other notes. Allergens follow as one quiet sentence ("Contains gluten, wheat and egg"), and anything not confirmed says "Ask staff" in ink with the info icon, the same icon as the allergen notice (`DishFactsLine`, `dishFacts`). Each fact is said once; the Popular section does not repeat "Popular".
- **No empty photo tiles.** A dish with no photo has no tile; a photo that fails to load falls back to the utensils tile.
- **Adding a dish** turns its "+" into a count, pops the cart bar's count and tells screen readers through the page's status line. No toast covers the cart bar.
- **The gift as a ticket** (`GiftTicket`): the restaurant's colours on top (logo, name, gift), a notched tear line, and a stub on Abar's paper. The claim page shows the gift's rules on the stub; the reward page puts the code, its QR code and the time left there.
- **An order, after it is sent** (A7, `OrderView`): a quiet title ("Order sent!" with the success check popping in once, or "Your order at Bella Casa" later), then one card with the number the diner tells staff (label above, the number in JetBrains Mono), the table as a `Tag`, the kit's `Stepper` (Received, Preparing, Ready, Served) and one status sentence that screen readers hear when it changes. The lines read like a receipt: quantity, name, choices, price in tabular figures. A cancelled order drops the steps and says so in the danger colour, with the restaurant's reason.
- **Problems where they are fixed.** When the restaurant refuses an order, a dish's problem shows under that dish, a table problem on the table field (which opens and takes focus), and only what concerns the whole order in a banner at the top of the sheet.
- **No eyebrows.** No small pill or tracked label above a heading. The heading speaks, with an icon in it when that helps.
- **One word for one thing.** The welcome gift is a gift everywhere: "Claim my gift", "Your gift is ready".

## Voice

Short, warm, plain. Buttons name their action. Errors say what went wrong and what to do. No exclamation marks in errors, no jargon, no "AI". All words come from `packages/shared/src/copy`.

## Before a UI pull request is ready

Render the changed screens at 360, 390 and 1280 px, run Impeccable's `critique` and `audit`, fix every P0 and P1, and put the scores and open findings in the pull request (`docs/BUILD_PLAN.md`, "Design language").
