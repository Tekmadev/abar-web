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

Motion explains, confirms or celebrates, and never blocks (`motion`): 120 ms for feedback, 220 ms for a state change, 380 ms for a sheet. Entrances ease out, exits ease in. The one authored moment on the menu is the cart count popping when a dish is added (`animate-pop-in`). On the Orders screen it is a new order's slow wash (`animate-attention`, 2.4 s, until accepted), which is the one looping motion in the product: it marks work waiting, across a kitchen. Reduced motion swaps movement for nothing, globally.

## The kit (`apps/web/components/ui`)

Every screen is built from the kit, and every kit part shows all its states in the gallery (`/dev/components`). A fix goes into the kit or a token, never into one screen's markup.

- **Button** (`Button`, `buttonVariants`): primary, secondary, tertiary and destructive; sizes sm, md and lg; full width on phones. One primary button per view. Two more for the Orders screen's one step per card: `success` (green, "Accept") and `ink` ("Mark ready"), so the step a card is at reads from its button's colour as well as its words.
- **TextButton**: an action that reads as words ("Not you? Sign out", "Send a new code", "Change number"). `size="touch"` when it stands alone, so it keeps a 48 px target.
- **IconButton** (`iconButtonVariants`): always labelled; ghost, surface, primary, and `quiet` beside text, such as a bar's close button.
- **GoogleButton**: "Continue with Google" with Google's own four-colour mark, unchanged, as Google's branding rules ask.
- **Fields**: `TextInput`, `TextArea` (grows with the text; notes for the kitchen), `PhoneInput`, `CodeInput` (its hint can be turned off when the heading already says it; `kind` sets which characters it takes, digits by default, `size="lg"` fills the width on a counter tablet, for a reward code, and `groupEvery` sets the boxes in groups, as an account code is written: ABCD-EFGH), `MoneyInput` (the currency's sign in front, a number pad, and only what an amount can hold; `size="lg"` for a screen that is all about the amount), `SearchInput`, `NativeSelect` (a real `<select>` with the kit's look, for short lists such as a birthday), `SelectInput` (the same with a label, a hint and an error, for a form), `Checkbox`, `ChoiceRow`, `Toggle`. An empty tick box or radio is outlined in `muted` (`ring-control`), so it can be seen (WCAG 1.4.11).
- **PinPad**: a staff PIN on big keys (64 px), dots instead of the digits, and one submit button; a keyboard types into it too. The hint under the dots turns into the error.
- **QuantityStepper**: `add` (green, floats on a menu row) and `quiet` (outlined, beside the main button in the dish sheet), so two loud controls never sit side by side.
- **Tag**: a status next to its subject (a table number, Required, "Not served right now"). Never a label above a heading. Tones include `pending` (the reward tint) for something under way, such as an order being prepared.
- **SegmentedTabs**: two or three views of one list in a pill ("Active · 4", "Done today · 38"), Radix Tabs underneath (arrow keys, each tab names its panel). `tone="header"` sits on a restaurant's coloured header bar: an outline (`ring-on-header-soft`), never a tint, so the header's own colour keeps its contrast with the text.
- **SegmentedLinks**: the same pill for views that each have an address of their own and are loaded from the server ("7 days / 30 days / 90 days"). Plain links in a `nav`; on a phone they share the width.
- **Chip**: a filter or a quick reply; a selected one fills with ink and shows a check. `compact` is for a row that shares the width, such as the days of the week: every chip keeps its size when selected, so it shows no check.
- **Feedback**: `Banner`, `Toast` (for things that happen out of view, such as "Link copied"), `EmptyState`, `Skeleton`, `Spinner`, `Progress`.
- **Overlays**: `Sheet` for tasks on a phone, `Modal` only when a choice must interrupt. A form in a `Modal` starts on its first field (`initialFocus`), and a field that gets the focus in a long form shows with its label. `Sheet` has `fill` for a task that needs the whole height from the start, such as the menu chat: it keeps its size while its content grows and stays above a phone's keyboard (`useVisibleArea`).

The brand mark shows only through `AbarLogo`, `BrandLoader` and `TableSunArt` (`components/brand`).

## Patterns

- **A dish as words, not tags.** A menu row is name, description, then one line: price, a badge ("Chef's pick"), confirmed diet claims in the success colour, spice, other notes. Allergens follow as one quiet sentence ("Contains gluten, wheat and egg"), and anything not confirmed says "Ask staff" in ink with the info icon, the same icon as the allergen notice (`DishFactsLine`, `dishFacts`). Each fact is said once; the Popular section does not repeat "Popular".
- **No empty photo tiles.** A dish with no photo has no tile; a photo that fails to load falls back to the utensils tile.
- **Adding a dish** turns its "+" into a count, pops the cart bar's count and tells screen readers through the page's status line. No toast covers the cart bar.
- **The bar at the foot of a menu** (`BottomBar`): "Ask about the menu" across the width while the order is empty, quiet (surface, with a border). With an order it shrinks to its icon beside "View order", which stays the one loud control.
- **An answer is made of the menu** (A4, `ChatSheet`): the guest's question in a soft tint of the restaurant's colour on the right, the answer on the page itself, not in a bubble. Words come first, if there are any, then the dishes as the menu's own rows (`MenuRow` `compact`: no photo, no description), with their "+". For a diet or an allergy there are no words: what it was judged by ("For: no peanuts"), then the dishes under a heading with an icon, a green check for a match, a red cross for not a match, the info icon for ask. Only a match has a "+". The allergen notice closes it, with "Confirm with your server".
- **Something to show the server**: the guest's question, what they need and the dishes, large enough to read across a table, with nothing else on the screen.
- **The gift as a ticket** (`GiftTicket`): the restaurant's colours on top (logo, name, gift), a notched tear line, and a stub on Abar's paper. The claim page shows the gift's rules on the stub; the reward page puts the code, its QR code and the time left there.
- **An order, after it is sent** (A7, `OrderView`): a quiet title ("Order sent!" with the success check popping in once, or "Your order at Bella Casa" later), then one card with the number the diner tells staff (label above, the number in JetBrains Mono), the table as a `Tag`, the kit's `Stepper` (Received, Preparing, Ready, Served) and one status sentence that screen readers hear when it changes. The lines read like a receipt: quantity, name, choices, price in tabular figures. A cancelled order drops the steps and says so in the danger colour, with the restaurant's reason.
- **An order for the kitchen** (D1, `OrderTicket` on the Orders screen): the table as the heading, "#41 · 3 min" under it, the stage as a `Tag` with its icon (New, Preparing, Ready), the lines as "2× Spaghetti" with the choices below, and the diner's notes in a tinted box with a pen. One full-width button for the next step and a quiet "Cancel order" under it; a cancellation asks why in a `Modal` (the diner sees the reason). A new order is outlined in the restaurant's colour (`ring-primary`) and washes slowly with its soft tint (`animate-attention`; under reduced motion, the outline alone) until someone accepts it. Cards fill a grid of 1 to 5 columns and arrive at the end, so the ones already there never move while staff tap them.
- **A round on the ticket** (`OrderTicket`): a group's order says "Round 2 · 4 people" under its number. Whom a dish is for stands at the end of its line in bold, or on a line of its own when the dish's name is long: a first name, "Sam 2" for the second Sam, or "Everyone".
- **A table's bill** (`GroupBill`, the Orders screen's "Groups" tab): the table, then one row per guest to tick when they pay, with the amount as the thing to look for (`ChoiceRow` with `strongDetail`, quieter once ticked), then the total and what is still to pay. "Close group" is quiet until everything is paid, then the one strong button; closing with something unpaid asks first. A tick shows at once and goes back if it could not be saved.
- **A code at the counter** (D1 to D3, `components/redeem`): one thing per screen, sized for a tablet at arm's length. The PIN, then the code (typed or scanned), then the reward: what it gives is the biggest line and everything staff must check sits under it as short facts. "Redeemed" fills the screen in the success colour (what it was, for whom, when and by whom), so it reads from across the counter; a refusal takes the same place and says why in plain words staff can repeat to the guest.
- **Points for a bill** (`components/redeem/guest-bill.tsx`): the same screen and the same steps as a reward, behind "Give points" in the `SegmentedTabs` at the top. Whose account it is, one amount, and a button that says what it will do ("Give 449 points"). A second bill on one visit asks before the amount is typed. When the guest's table ordered as a group, staff first say who the bill is for, with nothing chosen for them. "449 points given" fills the screen like "Redeemed", with a quiet "Undo" under "Next guest".
- **What happened, as a list** (`ActivityRow`): an icon for the outcome (a green check, a red cross for a refusal, a quiet arrow for points taken back), the reward, the points or the reason, who and when. The redeem screen's "Today" and the Staff page's activity share it.
- **The dashboard's frame** (`DashboardFrame`): the Abar logo, the restaurant (a picker when there are several) and the sections, beside the page on a desktop and above it on a phone. Owners sign in through `OwnerSignIn`, the same steps as setting up an Orders screen. `DashboardArea` gives every page the frame, the sign-in and the restaurant in the address.
- **The dashboard's sections on a phone** sit in one row, the icon over the word, so six fit at 360 px without scrolling. "Set up" is there only until the restaurant is live.
- **Setting up, step by step** (`SetupFrame`): the logo, one way out ("Save and exit"), the kit's `Stepper` and the page's title, without the dashboard's menu: one thing at a time. "Save and exit" needs only a name; "Continue" marks everything missing and goes to the first. One card per subject, and only what is needed is not "(Optional)".
- **A step left for later** keeps its number in the `Stepper` (`later`), never a check, so the last page and the steps agree on what is missing.
- **Opening, the last step** (`SetupOpen`): everything a restaurant needs in one list, each with its state in words ("Needed", "Can wait"), not only in color, and the way to put it right at the end of its row. "Open now" waits for what is needed and says so beside it. The page after it (`SetupLive`) is the one moment in setup with the Table sun, and then one thing to do: print the codes.
- **The dashboard's home** (C3, `HomePageView`): one thing to do next in the reward tint, then the numbers in one surface, grouped as guests, rewards and orders. On a computer the groups line up as a table of three columns; on a phone each number is across from its name. A number is never a card of its own, and there is no chart: what it was before stands under it in words ("Up from 272"), green only when it went up, never red when it went down. Nothing is compared with days before the restaurant was open.
- **Settings** (C10, `SettingsPageView`): one surface with a part per subject, the subject's name on the left on a computer and above it on a phone. A row says what is set and has one words-only action at its end ("Change", "Sign out"). What cannot wait moves to the top: while the restaurant is closed, its part comes first with the page's only filled button. A change is confirmed in the part it belongs to, never in a toast. Deleting comes last, outlined, and the red button is in its question, where the name is typed.
- **Setup's forms, later** (`SetupBasics` and `SetupBrand` with `back`): the same form without the steps, named after what it changes, with "Save" at the end and "Exit" to the settings.
- **A card for a table** (`TableCard`, `lib/print`): the restaurant's header color, its name or logo, the code on white, the gift in the biggest letters under it, the table and the address to type. One layout (`table-card.ts`) draws both the picture on the page and the PDF, so what is printed is what was shown. Two to a letter page, each printed twice with one half upside down: folded, it stands and reads from both sides. Letters are Nunito alone, which prints well and which a PDF can carry.
- **Opening hours** (`HoursField`): a switch for each day from Monday, then its times beside it (under it on a phone), "+" for a second sitting, and one link to use a day's hours all week. Closing after midnight says "Closes the next day".
- **What guests see** (`PhonePreview`): a phone with the restaurant's own page in it (header, a reward, dishes, the order button), drawn by `ThemeScope` with the colors being chosen. It follows each choice at once, stays in view beside the form on a desktop, and sits right under the colors on a phone. Its dishes are made up, and it is a picture, not controls.
- **A list an owner keeps** (the Staff and Rewards pages): a table on a desktop, where each row says it all under its name on a phone; the words "Edit" and "Stop" at its end, not icons. What is no longer in use sits under the list in its own section, with one step to bring it back. A step that can be undone there acts at once; one that cannot asks first.
- **The menu editor** (`components/dashboard/menu-*`): the owner's menu looks like the guest's. Each section is one card, each dish a row with the same facts line guests read (`DishFactsLine`), and the whole row opens the dish. One primary button, "Publish", in a bar that stays in view; on a phone only the buttons stay, and the search scrolls away.
- **A dish's photo** (`DishPhoto`, `PhotoPlaceModal`): "Add a photo" opens the device's own picker, then a window with the photo in the 4 by 3 frame it is kept in. It fills the frame from the start, so "Use this photo" alone is enough; it moves with a finger, a mouse or the arrow keys, and two fingers or two buttons zoom, as far as it stays sharp. The page then shows it in the form and in "How guests see it", where the menu's square cut is.
- **A dish's page** (`DishEditor`): one card per subject, as in setup. "On the menu today" stands apart from the form, because it acts at once: first on a phone, where it is what the page is opened for during service, and beside the form on a desktop, above "How guests see it".
- **What still needs doing** is said where it is done: "To check" filters the menu, the publish window lists the dishes that stop it as links, and the dish says why at its top.
- **Bringing in a menu** (`MenuImportPage`): one page that changes as it goes, choose, send, read, done, always with one thing to do. While it reads it shows the menu's own sections being ticked off, not a spinner. Every change moves the focus to the new heading.
- **Checking what was read** (`ReviewList`): only the dishes nobody is sure of, under their sections, each with its question in bold beside a question mark and the answer within reach: a price to type over, "Looks right", "Edit". An agreed dish leaves at once and the focus goes to the next. The button that agrees with all the rest is at the end, after the owner has seen them.
- **Bars that stay in view** never cover what the keyboard reached (WCAG 2.4.11): the list or form beside the bar gets a scroll margin as tall as the bar (`**:scroll-mb-24`) and `ref={keepFocusInView}`, which Safari needs.
- **Putting things in order**: an up and a down arrow on every row, saved in one go. No dragging.
- **Points in money.** An owner sets a price in points, so the page says what it means in spending as they type ("Reached after spending $100"), and beside every price in the list.
- **A reward at the counter**: what to give is the biggest line, then where it comes from: the gift's name, or "Paid with 1,000 points".
- **Problems where they are fixed.** When the restaurant refuses an order, a dish's problem shows under that dish, a table problem on the table field (which opens and takes focus), and only what concerns the whole order in a banner at the top of the sheet.
- **No eyebrows.** No small pill or tracked label above a heading. The heading speaks, with an icon in it when that helps.
- **One word for one thing.** The welcome gift is a gift everywhere: "Claim my gift", "Your gift is ready".

## Voice

Short, warm, plain. Buttons name their action. Errors say what went wrong and what to do. No exclamation marks in errors, no jargon, no "AI". All words come from `packages/shared/src/copy`.

## Before a UI pull request is ready

Render the changed screens at 360, 390 and 1280 px, run Impeccable's `critique` and `audit`, fix every P0 and P1, and put the scores and open findings in the pull request (`docs/BUILD_PLAN.md`, "Design language").
