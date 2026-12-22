# Abar: Design Brief (Session 1 of 3)

> Working name: **Abar** (আবার, "again" in Bengali). Domain: abar.food. Name is a variable in this doc; see Section 13 for a conflict to resolve.
> Audience for this file: the **design session** (a fresh Claude chat that will design the screens). Read it fully before designing.
> Next steps: design session produces screens and tokens, then a build session turns them into a phased Claude Code build plan (separate MD).

---

## 0. How to use this brief

- This brief is the source of truth for product, scope, design language and screen list.
- Design every screen listed as **P0** first, then **P1**. **Later** items only need a reserved slot in the layout.
- Everything is designed at **flagship level**. There are no pricing tiers, paywalls, upgrade screens or locked states in the MVP (see Section 2).
- Where this brief gives a hex value, font or number, use it. Where it says "explore", propose 2 to 3 options and recommend one.
- Output expectations are in Section 12.

---

## 1. Product in one paragraph

Abar turns a restaurant's one-time diners into regulars. A diner scans a QR code on the table, claims a welcome reward (for example a free appetizer on the next visit), and uses an AI chat menu that answers questions like "do you have chicken dishes?" and "is it gluten-free?". After the meal, Abar handles the review request, birthday offer, expiry reminder, loyalty points and "bring a friend" referral, using push notifications first and SMS as a fallback. Restaurants sign up themselves (self-serve SaaS) and AI themes the diner experience with their logo and colors, so it feels like the restaurant's own app. Diners use **one shared Abar app** across all participating restaurants.

**Vision:** every first visit becomes a reason to come back. Simple enough for anyone to use ("idiot-proof", like Instacart), warm and appetizing, and premium enough that an independent restaurant feels it has a big-chain loyalty app.

**Name meaning:** আবার (abar) = "again". The brand idea is "come back again". Use it in copy and the logo story.

**Reference concept:** a viral sample video showed the flow with a fictional "Bella Casa" restaurant and a diner named Mary: scan, offer, 4-field capture, unique code valid 14 days, AI chat menu with allergen question, order to kitchen, review, birthday SMS 7 days before, reminder 7 days later, redeem and earn points, referral, loop. Abar is a productized, better version of that.

---

## 2. Locked decisions

| Topic | Decision |
|---|---|
| Surfaces | (1) Diner **web** page opened by QR, (2) Diner **mobile app** (React Native, shared across restaurants), (3) Owner **web dashboard**, (4) Staff **redeem web page** |
| Diner app purpose | Push notifications and a great rewards experience. QR page is web (no install needed to start). Web page shows an "Get the app" banner at the top |
| Restaurant branding | One shared app. Each restaurant gets its own look. **AI reads the logo at signup and generates the theme** (header color, accents, reward card) |
| Owner side | Web dashboard (not in the app) |
| Messaging | **Push first, SMS fallback** for guests without the app |
| Business model | Self-serve SaaS, **restaurants only** at launch |
| Tiers | **None in MVP.** Build every feature at the most premium level. Add pricing and feature locks after MVP. Keep one `hasFeature(restaurant, feature)` check that always returns true so tiers can be added later without redesigning screens |
| v1 scope | Core capture, AI menu and ordering, SMS and reviews, staff redemption, owner onboarding and basic dashboard |
| Later versions | Nearby restaurants by location (while-using), loyalty points depth, referrals polish, analytics depth, wallet passes, French and Bengali UI |
| Backend | Supabase |
| Testing | Android APK per major version first. iPhone builds later (Apple Developer account to be purchased) |
| Design source | No paid Mobbin. References come from public apps (Section 10) |

---

## 3. Surfaces and scope

**Priority key:** P0 = design now, in MVP. P1 = design now, may ship right after MVP. Later = only reserve space.

### A. Diner web (QR flow, mobile web)
P0: A1 Welcome offer, A2 Claim reward, A3 Reward ready, A4 AI menu, A5 Item detail, A6 Cart and place order, A7 Order placed, A8 Rate experience, A9 Review prompt, A10 Get-the-app banner and install nudge.

### B. Diner app (React Native)
P0: B1 Splash and onboarding, B2 Sign in (phone code), B3 Notification permission primer, B4 Home, B5 Scan, B6 Restaurant page, B7 AI menu chat, B8 Cart and checkout, B9 Order status, B10 Rewards wallet, B11 Reward detail and redeem, B12 Profile and dietary preferences, B13 Notifications inbox.
P1: B14 Points history, B15 Bring-a-friend share, B16 Settings.
Later: B17 Nearby restaurants list (location while using the app), B18 Wallet pass.

### C. Owner web dashboard
P0: C1 Sign up and AI brand setup, C2 Menu import and review, C3 Dashboard home, C4 QR codes, C5 Offers and automations, C6 Staff.
P1: C7 Guests list and guest profile, C8 Reviews and feedback inbox, C9 Campaign message preview and send, C10 Settings and compliance text.

### D. Staff redeem page (web, tablet or phone)
P0: D1 Enter or scan code, D2 Verify and redeem, D3 Result.

---

## 4. Design principles: "idiot-proof"

Benchmark: **Instacart**. Its strengths to copy: one obvious action per screen, plain words, big touch targets, identical layout for every store with only the header color and logo changing, a calm neutral base, highlights used sparingly, and no traps (the "No thanks" button is as visible as "Try free").

Rules every screen must follow:

1. **One primary action per screen.** Make it the most prominent element.
2. **Plain words.** Labels like "Scan", "Rewards", "Orders", "Help". No jargon.
3. **Maximum 4 bottom tabs.** Labels under every icon.
4. **Big targets:** minimum 48 px touch targets, body text at least 16 px.
5. **Always show progress.** Example: "2 more visits to your free dessert."
6. **Reward code is one tap from Home.**
7. **Reversible actions.** Undo for removing a cart item, confirm only on destructive actions.
8. **Friendly errors.** Say what happened and what to do next. Never show codes.
9. **Same layout for every restaurant.** Only theme tokens change.
10. **Fast first moment.** The QR page shows the offer or menu within about 2 seconds on a mid-range phone. Until then it shows Abar's loading screen (section 5.7).
11. **Equal-weight escape.** "Maybe later" and "No thanks" are always visible and easy to tap.

---

## 5. Design language

### 5.1 Overall style
Warm, clean and appetizing. A cream canvas, white cards, bold rounded headings, big food photos, and one confident action color. Playful in small moments (rewards, confetti), calm everywhere else. Not dark, not techy, not fast-food loud. (A dark purple look from the original sample video was considered and rejected: blue and purple tones do not suit food, and research on food color points to warm tones as appetite-friendly.)

### 5.2 Color tokens (Abar default theme)

Contrast ratios below were computed for this brief (WCAG). Re-verify if any value changes.

| Token | Hex | Use | Contrast note |
|---|---|---|---|
| `bg` | `#FAF6F0` | App canvas (warm cream) | |
| `surface` | `#FFFFFF` | Cards, sheets, inputs | |
| `ink` | `#1F1B16` | Primary text | 15.9:1 on cream |
| `muted` | `#6B6259` | Secondary text | 5.55:1 on cream, 5.97:1 on white |
| `line` | `#E9E1D6` | Dividers, borders | |
| `brand` (Abar tomato) | `#C93A17` | Primary buttons, links, key accents | White on brand 5.12:1. Brand on cream 4.76:1 |
| `brandSoft` | `#FBE7E0` | Tinted backgrounds, chips | |
| `success` | `#17783F` | Add buttons, confirmations, "In stock" | White on success 5.53:1 |
| `reward` | `#F5B82E` | Points, reward highlights, deal tags | Use `ink` text on it (9.6:1) |
| `danger` | `#B3261E` | Errors | White on danger 6.54:1 |

Rules: one bold action color per screen. Yellow is for deal and reward tags only. Never use blue or heavy black as a brand surface in food contexts (black is allowed only as a restaurant's own theme).

### 5.3 Per-restaurant theme engine (core feature, design it carefully)

Goal: when a diner opens a restaurant, the **header, primary buttons and reward card take that restaurant's color**, the way Instacart tints the whole store page (Walmart blue, Food Basics green, Fortinos black).

- **Inputs:** logo (required), optional brand color override, restaurant name.
- **AI step at signup:** extract a dominant brand color from the logo and propose a theme. Show a live preview. Owner can accept, pick from 3 alternates, or type a hex.
- **Generated tokens:** `primary`, `onPrimary`, `primarySoft`, `headerBg`, `onHeader`.
- **Page colors (Shajeed, 2026-12-14):** the **whole restaurant page** takes the restaurant's colors, not only the header and buttons. A restaurant may also have page colors: `scheme` (light or dark), `bg`, `surface`, `sunken`, `ink`, `muted`, `line` and `primarySoft` (chips and dish tiles on that page). They are stored apart from the theme (`restaurants.page_theme`), so app builds that only know the five theme colors keep working. Without page colors the page is Abar's light page. Status colors (`success`, `reward`, `danger`, their soft and "on" variants, `focus`, `scrim`) are fixed per scheme: Abar's for light pages, a tuned set for dark pages (`pageStatusColors` in the shared tokens).
- **Guardrails (must be designed and shown to the owner):**
  - `onPrimary` text must meet **4.5:1** contrast. The engine picks white or ink automatically and darkens or lightens the primary until it passes.
  - If the logo is very light, near-white or low-chroma, fall back to the Abar default with a gentle prompt to choose a color.
  - Page colors: `ink` and `muted` must meet **4.5:1** on `bg`, `surface`, `sunken` and `primarySoft`; the theme's `primary` must meet **3:1** on `bg` and `surface`; the scheme's status and focus colors must hold on the page too. Page colors that fail are not used: the page falls back to Abar's light page (`pageColorIssues` and `restaurantPageColors` in the shared package). Only server code writes page colors, after the same check.
  - Never let a theme change layout, font or spacing.
- **Design deliverable:** show the same Restaurant Page and Reward card in at least **5 contrasting themes** (for example red, green, deep navy, black and gold, pastel) to prove the system holds.

### 5.4 Typography

Primary recommendation:
- **Headings:** Nunito, ExtraBold (800). Rounded, friendly, matches the 2026 trend toward rounder, warmer type.
- **Body and UI:** Inter (400, 500, 600). Very readable at small sizes.
- **Bengali fallback (for future Bengali UI):** Noto Sans Bengali, because Nunito does not cover Bengali script.
- **Alternate to explore:** Fraunces (soft serif) for restaurant name and hero headings to add warmth. Show it as option B and recommend one.

Type scale (px, mobile): Display 32/38, H1 26/32, H2 20/26, H3 17/22, Body 16/24, Small 14/20, Caption 12/16. Never go below 12. Dynamic type must not break layouts.

### 5.5 Shape, spacing, elevation
- Spacing grid: 4 px base (4, 8, 12, 16, 24, 32).
- Radius: cards 16, buttons pill (full), inputs 14, chips pill, sheets 24 top.
- Elevation: mostly flat with a 1 px `line` border. One soft shadow level for floating elements (cart bar, bottom sheets).
- Layout: 16 px side margins. Thumb-friendly bottom actions.

### 5.6 Iconography and imagery
- Icons: rounded, 2 px stroke, filled when selected. Always paired with a text label in navigation.
- Food photography is the hero. Use real photos, cropped consistently (4:3 or square). Provide a **no-photo fallback** card (colored tile with a simple dish icon) because many small restaurants have few photos.
- Illustrations: simple, warm, spot-style for empty states and onboarding.

### 5.7 Motion (tokens and moments)

Principles: motion explains, confirms or celebrates. It never blocks. Respect "Reduce Motion".

Tokens:
- Durations: `fast` 120 ms, `base` 220 ms, `slow` 380 ms, `celebrate` 1200 to 1800 ms.
- Easing: standard ease-out for entrances, ease-in-out for moves, a gentle spring for rewards and the cart.
- Libraries assumed: Reanimated for UI motion, Lottie for celebration animations (keep files small).

Moments to design (and annotate with timing):
1. **Reward claimed:** the gift or reward card opens, a tasteful confetti burst, light haptic.
2. **Add to cart:** the "+" morphs to a quantity stepper, cart bar slides up and shows progress.
3. **Order placed:** check mark draws, short confetti, "Sent to the kitchen."
4. **AI thinking:** a friendly typing indicator and a short status line like "Checking the menu...".
5. **Points earned:** counter ticks up with a soft pop and a haptic tick.
6. **Streak or milestone:** bigger celebration (milestones correlate with reorder behavior in industry case studies).
7. **Loading:** Abar's loading screen while a whole page is on its way (Shajeed, 2026-12-22): the Table sun, with your seat sliding in to the table on the way to a menu. Skeletons where part of the page is already drawn. Never a blank page or a spinner alone, and never a page held back for an animation.
8. **Screen transitions:** simple slide or fade. Shared-element transition from restaurant card to restaurant page is a nice-to-have.

### 5.8 Haptics
Light impact on add-to-cart and button confirms, success notification on reward claim and redeem, warning on errors. Short and rare.

### 5.9 Accessibility (non-negotiable)
- WCAG AA contrast everywhere, including generated restaurant themes.
- 48 px touch targets, visible focus states, screen-reader labels on every icon and button.
- Do not rely on color alone for status ("Preparing", "Ready" need icon plus label).
- Support dynamic type and Reduce Motion.

### 5.10 Dark mode
Not in MVP as a diner setting: Abar's own screens are light only. A restaurant page can still be dark when the restaurant's own page colors are dark (5.3); those pages use the dark status colors.

---

## 6. Screen specs

For every screen the designer should also produce: **default, loading (skeleton), empty, error, and offline** states where relevant.

### A. Diner web (QR flow)

**A10 Top banner (applies to all web pages):** thin dismissible bar: "Get the Abar app for rewards and offers" with an "Open" or "Get" button and an X. Dismiss remembers for 7 days.

**A1 Welcome offer.** A short card on top of the menu: gift icon, headline "Your first order comes with a gift", the gift ("A free appetizer") and its conditions in one line, "Yours on your next visit" first. Nothing to press. (Changed 2026-12-22, Shajeed: the gift comes with the first order, no longer before it.)

**A2 Claim reward.** From the page of an order placed without an account: the mobile number and its texted code, then **first name and email**; after Google, only the number. (Changed 2026-12-22, Shajeed. The rest of this paragraph is the first brief.) Progressive profile to reduce friction. Step 1 asks only **first name and mobile number**. A clear **unchecked** consent checkbox for texts and push (see Section 9). Primary: "Get my reward". Birthday and email are optional and asked after the order or on the reward screen ("Add your birthday for a surprise"). Phone verification by one-time code.

**A3 Reward ready.** Reward card in the restaurant theme: reward name, "for [Name], next visit", **unique code** (large, monospaced) and a **14-day countdown**. Primary: "See the menu". Secondary: "Save to the app".

**A4 AI menu.** Menu is a normal scrollable list with category tabs plus a persistent **"Ask about the menu" bar** at the bottom. Typing opens the chat sheet. Suggested prompts as chips: "Vegetarian options", "Something gluten-free", "What's popular?". Answers show **item cards** (photo, name, price, dietary tags, "+" button). Every dietary answer ends with a short disclaimer and a "Confirm with your server" link (see Section 9). Items needing confirmation show a small "Ask staff" tag.

**A5 Item detail.** Bottom sheet: big photo, name, description, price, allergen and dietary tags (GF, Dairy-free, Contains nuts, etc.), modifiers, quantity, primary "Add to order".

**A6 Cart and place order.** Sticky bottom cart bar (like Instacart) showing item count and total. Cart screen: items, table number (prefilled from the QR), notes for the kitchen, total, primary "Place order". Dine-in order flow only for MVP.

**A7 Order placed.** Celebration. "Order placed. Sent to the kitchen." Table and order number. Below: a soft prompt to download the app to track points and see the reward.

**A8 Rate experience.** After the meal (triggered by time or staff). Five big stars, one optional tap-to-add comment, primary "Send". 

**A9 Review prompt.** Shown after rating. Everyone can reach the public Google review link. Low ratings (1 to 3) additionally get "Tell the manager privately", **without hiding the public link** (Google policy: do not block unhappy guests from reviewing publicly).

### B. Diner app

**Navigation:** 4 bottom tabs: **Home, Scan (center, emphasized), Rewards, Profile**. Orders live under Profile and on Home as "Active order".

**B1 Splash and onboarding.** 3 short cards max: "Scan at the table", "Ask the menu anything", "Earn rewards, come back". Skip always visible.

**B2 Sign in.** Phone number, then one-time code. If arriving from a QR claim, the account already exists and the user just verifies.

**B3 Notification permission primer.** Friendly pre-permission screen explaining value ("We'll tell you when your reward is about to expire") before the system prompt. "Not now" is equal weight.

**B4 Home.** Top: greeting and a search field (placeholder "Search restaurants", used later). Sections in this order:
1. **Active order or ready reward** card (if any).
2. **My restaurants** (horizontal cards with each restaurant's color and logo, points or next reward).
3. **Buy again / Visit again** quick actions.
4. **Nearby** reserved slot (Later): section header with a gentle "Turn on location" empty state.
Do not overload. If the user has no restaurants yet, show a clean empty state with a big "Scan a table QR" button.

**B5 Scan.** Full-screen camera with a framing guide and one line of text: "Point at the QR code on your table." Flashlight toggle. Permission denied state with "Open settings". Fallback "Enter restaurant code".

**B6 Restaurant page (the white-label showcase).** Themed header with logo, name, a search bar ("Search the menu"), an info strip (hours, "Dine-in"), then: reward banner with progress, category chips, menu sections with photo cards and green "+" buttons, an **"Ask Abar about the menu"** floating button, and a sticky cart bar. Layout identical for every restaurant.

**B7 AI menu chat.** Full chat with suggested prompts, item cards inside replies, thinking state, disclaimer footer on dietary answers, and a "Talk to staff" escape. Saved dietary preferences (from Profile) are applied and shown as small chips at the top ("Gluten-free on").

**B8 Cart and checkout.** Same pattern as the web cart. Payment is out of scope for MVP: order goes to the kitchen and the bill is paid at the restaurant (confirm in design copy: "Pay at the table").

**B9 Order status.** Simple stepper: Received, Preparing, Ready. Icon plus label on every step.

**B10 Rewards wallet.** One card per restaurant, each in its theme color: points or stamps progress, next reward, and any active reward with expiry. Tap a card to open B11. Tabs: Active, Used, Expired.

**B11 Reward detail and redeem.** Large code and QR, restaurant name, rules in plain words ("Valid with an entree. Dine-in only. Expires Dec 24."), countdown, primary "Show to staff". A "How it works" link.

**B12 Profile and dietary preferences.** Name, phone, birthday, dietary chips (vegetarian, vegan, gluten-free, dairy-free, nut allergy, halal, etc.), language, notification toggles. Footer: "Dietary preferences help the menu assistant but always confirm with staff."

**B13 Notifications inbox.** List of offers and reminders with unread dots. Tapping deep-links to the reward or restaurant.

**B14 to B16 (P1):** points history list, a share sheet for "Bring a friend" with a preview of the offer, and a standard settings screen.

### C. Owner web dashboard

Responsive but desktop-first. Left sidebar navigation (Home, Menu, Offers, Guests, Reviews, QR codes, Staff, Settings). Use the same design tokens with the Abar default theme (the dashboard itself is not themed per restaurant).

**C1 Sign up and AI brand setup.** A guided, 4-step wizard with a progress bar: (1) restaurant basics, (2) upload logo and see the **AI theme preview** (live phone mockup, 3 alternates, hex override), (3) import menu, (4) choose first offer and download table QR. Finishing shows a "You're live" moment.

**C2 Menu import and review.** Upload PDF, photo or spreadsheet. AI extracts items into an editable table: name, description, price, category, photo, **allergen and dietary tags**. Flag low-confidence rows. Owner must review and tick a confirmation that allergen tags are accurate before publishing. Show the diner-side preview.

**C3 Dashboard home.** Cards for: QR scans, guests captured, rewards claimed, rewards redeemed, repeat visit rate, referral conversions, average rating trend. A date range switcher. One plain-language "What to do next" suggestion (for example "12 guests haven't redeemed. Send a reminder."). Include empty and first-week states.

**C4 QR codes.** Generate per-table QR codes with table names or numbers. Print-ready sheet (PDF) with the restaurant theme and the reward hook ("Scan for a free appetizer"). Preview of the table tent.

**C5 Offers and automations.** Offer builder with rules: reward item, minimum spend, dine-in only, valid days (slow-day windows), expiry (default 14 days), one use per guest. Automation toggles with message previews: Welcome, Expiry reminder, Birthday (7 days before), Win-back (30 days), Referral. Each shows channel order (push, then SMS) and a live preview of what the guest sees.

**C6 Staff.** Add staff with a PIN. Shows redemption activity.

**C7 Guests (P1).** Searchable table with last visit, visits, points, preferences. Guest profile with timeline.

**C8 Reviews and feedback (P1).** Inbox that separates private feedback from public reviews. Low-rating alerts to the manager.

**C9 to C10 (P1):** campaign composer with preview and consent summary, and settings including the consent and disclaimer text editor.

### D. Staff redeem page

Designed for speed under pressure, usable one-handed.
- **D1:** large code entry (or camera scan) and a PIN if required.
- **D2:** shows reward, guest first name, rules and any condition ("Needs an entree"). Primary green "Redeem". Secondary "Not valid".
- **D3:** big success or failure with the reason in plain words and a "Next" button. Sound or haptic on success.

---

## 7. Component inventory (design these as a library)

Buttons (primary, secondary, tertiary, destructive, icon), pill chips (filter, dietary tag), inputs (text, phone, code, search), checkbox and toggle, cards (restaurant, menu item, reward, stat, order), bottom sheet, modal, toast, banner (info, warning), progress bar and stepper, quantity stepper, cart bar, tab bar, top app bar with themed variant, list rows, tags (deal, dietary, status), avatar and logo tile, empty state, skeleton, rating stars, countdown, code display, QR display, chat bubble (user, assistant, item card inside bubble), table and data grid (dashboard), wizard stepper (dashboard).

Each component needs states: default, pressed, disabled, loading, error, focused.

---

## 8. UX copy voice

Friendly, short and plain. A warm host, not a marketer. Examples:
- Offer: "Your first order comes with a gift."
- Reward ready: "Your free appetizer is waiting for you next visit."
- Reminder: "Hey Mary, your free appetizer expires in 7 days."
- Empty: "No rewards yet. Scan a table QR to get your first one."
- Error: "That code didn't work. Check the letters or ask your server."
- Disclaimer: "Menu details can change. Please confirm allergens with your server."

Avoid: jargon (loyalty, CRM, funnel), pressure language, and humor on allergy topics.

---

## 9. Compliance and safety UI requirements

1. **SMS and push consent:** an explicit, **unchecked** checkbox with clear wording (what messages, how often, that data rates may apply, and that they can reply STOP). Keep a record of consent. Applies in Canada (CASL) and the US (TCPA). Final legal wording to be reviewed before launch.
2. **STOP and HELP:** every SMS flow includes a visible opt-out line. In-app notification settings let the user switch channels off at any time.
3. **Allergen safety:** diet and allergen answers use **restaurant-managed structured tags**, not free-form AI claims. Every dietary answer shows the disclaimer and a "Confirm with your server" action. Items marked "Ask staff" never get a firm "safe" label.
4. **Reviews:** do not gate or hide the public review link based on rating.
5. **Data minimization:** ask only for first name and phone at the start. Birthday and email are optional and explained ("for a birthday surprise").
6. **Promo abuse:** offers are single-use, expiring and (where set) tied to minimum spend, enforced by staff redemption.

---

## 10. Reference apps and what to borrow

| App | Borrow |
|---|---|
| **Instacart** | Per-store tinted header on an identical layout, cream and white base, big search bar, green "+" buttons, sticky cart bar with progress, filter chips, equal-weight "No thanks", plain section names. The main benchmark for "idiot-proof" |
| **Starbucks** | Rewards as the home of the app, clear points progress, reorder shortcuts |
| **Chipotle** | Frequency mechanics that feel like a game (progress, streaks, milestones) |
| **Panera** | Very minimal home with few options |
| **Dunkin' / Domino's** | Offers surfaced clearly, simple order tracking |
| **Grubhub** | Celebration animation at order milestones |
| **Owner.com, Popmenu, SevenRooms, OpenTable** | Owner-side patterns: guest data, automation, reputation, dashboards (benchmark features, not styling) |

Industry note used in this brief: food and drink apps are shifting toward "repeat-first" experiences (reorder before browse), and delivery apps dominate downloads.

---

## 11. Technical constraints the design must respect

Preliminary stack (the build brief will finalize it):

- **Mobile:** React Native with Expo and TypeScript, Expo Router, Reanimated, Gesture Handler, Lottie, Expo Haptics, Expo Camera (QR), Expo Notifications, Expo Location (Later).
- **Web (diner and owner):** Next.js in a monorepo with the app, sharing a **design tokens package**.
- **Backend:** Supabase (Postgres, auth, row-level security for multi-restaurant data, edge functions, storage, PostGIS for nearby search later).
- **AI:** LLM API for the menu assistant, menu import, and logo-to-theme. Menu answers must be grounded in the restaurant's structured menu data.
- **Messaging:** push first, SMS provider for fallback.
- **Theming:** tokens are applied at runtime from the restaurant theme. The design must use tokens (not hard-coded colors) so a single theme object restyles every screen.

Design implications: avoid effects that are expensive on mid-range Android (heavy blurs, large animated gradients). Keep Lottie files small. Images are lazy-loaded with skeletons. Design for narrow (360 px) and large (430 px) phone widths.

---

## 12. Deliverables expected from the design session

1. **Design tokens** as a JSON file: colors, type scale, spacing, radius, elevation, motion durations and easings, and the theme-engine token set (`primary`, `onPrimary`, `primarySoft`, `headerBg`, `onHeader`).
2. **Component library sheet** with all states (Section 7).
3. **All P0 and P1 screens** (Section 3) at 390 px mobile width for A and B, desktop width for C, and tablet or phone for D. Include the state variants in Section 6.
4. **Theme proof:** the Restaurant Page and Reward card in 5 different restaurant themes.
5. **Motion spec:** a short table for each moment in Section 5.7 (trigger, duration, easing, haptic, reduce-motion fallback).
6. **Key flows** as connected prototypes or flow diagrams: QR claim to first order, app install and sign in, redeem at the table, owner signup to live.
7. **Logo direction** (2 to 3 options) and app icon: lowercase rounded wordmark "abar", with an optional Bengali "আবার" lockup. Idea: the letter "a" whose tail curls into a loop or return arrow ("again"). App icon on the tomato color with a cream mark.
8. A short **design rationale and open questions** list.

Handoff note: after the screens exist, a separate session will review them and write the detailed, phased build plan for Claude Code (modules, versioning, an Android APK for each major version, iPhone builds later).

---

## 13. Open items and risks

1. **Name conflict (decide before launch):** an app named "Abar | ابار" already exists in the Food & Drink category on the US and Canadian App Store, from an Arabic-market company that also has "Abar Supervisor" and "Abar Driver" apps. Confirm with a formal trademark search (CIPO and USPTO) and consider a distinctive store name such as "Abar: Rewards & Menu". If the risk is too high, swap the name. Keep the name in one place in the design so changing it is easy.
2. **Domain:** abar.food was chosen. Confirm it is registered and that the `.food` price is acceptable. A short app deep-link domain may also be needed later.
3. **Legal copy:** SMS and push consent wording, privacy policy and terms need legal review before launch.
4. **Language:** English first. French and Bengali later. Choose fonts and layouts with text expansion and Bengali script in mind.
5. **Payments:** none in MVP (pay at the table). Revisit after MVP.
6. **Mobbin screenshots:** not available in this phase. If you want live references, the design session can pull a few public screenshots of the apps in Section 10.

---

## 14. Research notes used (for context)

- Warm tones such as red, orange and yellow are the common choice for food brands, while heavy blues are generally avoided in food menus.
- 2026 type trends favor rounder, warmer fonts for headlines paired with a very legible body font such as Inter.
- Celebration animation tied to order milestones is used by major food apps and is associated with better reorder behavior.
- Food and drink app downloads are dominated by delivery apps, and leading apps are optimizing for repeat orders.
- Pricing benchmarks for restaurant growth software run roughly from $149 per month upward (for example OpenTable) to $249 or more per month (Owner.com). Use later when defining tiers.
