# Progress

Newest phase first. Each entry says what shipped, what changed from the plan, and known issues.

## Deleting an account (branch `feat/delete-account`)

Apple and Google ask for it before the app goes to the stores (OPEN_QUESTIONS 43).

### Shipped

- **A page to delete an account without the app,** `/delete-account`: confirm the number, see what would be lost, delete. It says beforehand what goes and what restaurants keep.
- **The database side, for the page and the app alike** (`docs/DATA_MODEL.md`, "Deleting an account"): the person goes from every table; orders, bills and stars stay with the restaurant, as nobody's.
- **It waits when it should:** while an order is in the kitchen or a table's bill is open, and for whoever runs a restaurant.
- The phone and code form of the staff screens is now `PhoneSignIn`, shared with this page.

### Known issues

- Nothing works until the migration `20270116090000` is on the database.
- On abar.food the page is behind the opening-soon page until launch. It has to be open when the app goes to the stores (RUNBOOK, "Deleting an account").
- The app has no button for it yet (shared 0.2.53, "App action").
- What is kept, and the words, wait for Shajeed's yes (OPEN_QUESTIONS 139).

## W8, third part: a gift for guests who stopped coming (branch `feat/win-back`)

Shajeed's choice, 2026-12-28: win-back starts with app notifications.

### Shipped

- **A win-back gift an owner sets** on the Rewards page: what the guest gets, after how many days without a visit (30 at first), a minimum bill, how long it lasts, and whether only when they eat there.
- **Given by itself, and the phone tells them:** "We miss you at Bella Casa". Once in half a year at the most, never at night, and under the limits that hold for every message (`docs/DATA_MODEL.md`, "Win-back gifts").
- **Only for guests who said yes to that restaurant's offers by notification.** That yes is new, with statements of its own, and is given in the app alone (OPEN_QUESTIONS 138).

### Changed from the plan

- The plan has win-back by text and email as well. Those come later, with the texts and emails of W8.

### Known issues

- Nobody gets a gift until the migration `20270115090000` is on the database and the app asks for the yes (shared 0.2.52, "App action").
- The wording of the new statements waits for the lawyer (OPEN_QUESTIONS 31).

## "Our whole menu is halal" (branch `feat/whole-menu-halal`)

Shajeed's request, 2026-12-30: a restaurant whose food is all halal says so once, not on every dish.

### Shipped

- **A switch in the dashboard's settings,** "Our whole menu is halal", with who certified the food, which is optional for now (Shajeed, 2026-12-30). Guests see nothing until "Show it to guests", and switching it off counts at once.
- **"100% Halal" in the restaurant's header** on the website, with "Certified by ...", or "Stated by the restaurant" when it did not tell. The app gets the same field and words (shared 0.2.51).
- **The menu chat answers "Is this halal?"** with "The restaurant says its whole menu is halal", with who certified it if the restaurant told. It vouches for no allergen and no other diet.
- **Dishes to look at first:** the settings name the dishes on the menu that mention pork or alcohol.

### Known issues

- It shows once the migration `20270114090000` is on the database. Until then the settings leave the part out.
- Canada's food rules want the certifier's name wherever food is called halal. The badge can be shown without it for now, and the "Halal" label on a single dish has none: for the lawyer before launch (OPEN_QUESTIONS 141).
- The chat's rules changed, so an eval run is due before the release (docs/AI.md, "Evals"). Its 103 questions pass their own checks.

## Found by Google and AI assistants (branch `feat/found-on-google`)

Shajeed's request, 2026-12-28: abar.food did not show up on Google, and the site has to be ready before Search Console, for search engines and AI assistants alike.

### Shipped

- **A title and description that say what Abar is,** in search results and shared links. Before, they said "Opening soon".
- **`/robots.txt` and `/sitemap.xml`,** one address per page, and who Abar is as data on the home page.
- **"What is Abar?"** near the foot of the opening-soon page: one line and four questions that open.
- **A test that every new page is either for search engines or says it is not** (RUNBOOK, "Google and AI assistants").

### Known issues

- Google and the assistants decide by themselves when, and whether, they show the site.
- Search Console is Shajeed's to set up, once this is on abar.food (RUNBOOK, the same part).
- Restaurants' pages are not in the sitemap yet: before launch nobody sees them (OPEN_QUESTIONS 140).

## Orders at any time on a test restaurant (branch `feat/order-any-time`)

Shajeed's request, 2026-12-27: test ordering at night, when the restaurant is closed.

### Shipped

- **A switch in the dashboard's settings,** "Take orders at any time", only on restaurants the team marked as test ones, and off at first.
- **While it is on,** opening hours and the times of a part of the menu stop no order, alone or in a group, and guests are not told the restaurant is closed (`docs/DATA_MODEL.md`, "Test restaurants"). The app needs no new version.

### Known issues

- The switch shows once the migration `20270111090000` is on the database.
- Another test restaurant is put on the list by hand (RUNBOOK, "Test restaurants").

## W8, second part: a gift for guests' birthdays (branch `feat/birthday-gift`)

Guests already tell Abar their birthday "for a birthday surprise". Now there can be one.

### Shipped

- **A birthday gift an owner sets** on the Rewards page: what the guest gets, a minimum bill, how many days after the birthday it lasts, and whether only when they eat there.
- **Given by itself, a week before the birthday,** to guests who have been at the restaurant, once a year (`docs/DATA_MODEL.md`, "Birthday gifts"). It is a reward like any other, so the app and the staff's screen need nothing new.
- **The phone tells them:** "A treat for your birthday", under the rules that hold for reminders.
- **A switch for reminders** on the same page. The welcome gift, the birthday gift and the switch are one list, "Gifts and reminders".

### Changed from the plan

- The plan has a page of its own for automations, with a preview of each message. Two of them fit on the Rewards page, where the welcome gift is already; the page can come with the ones that write to guests.

### Known issues

- Nobody gets a gift until the migration `20270110090000` is on the database.
- A guest without the app gets the gift too, but hears of it only when they open their rewards. Texts and emails come later in W8.

## Before the first pilot: no ordering in Quebec yet (branch `feat/quebec-no-ordering`)

Shajeed decided on 2026-12-22 that Abar takes no orders in Quebec until Revenu Québec has said what applies to them (OPEN_QUESTIONS 36).

### Shipped

- **The database holds it** (migration `20270109090000`): a restaurant in Quebec opens with its menu, its rewards and its points, and no order starts there, from the website, the app or a group.
- **The owner reads it where they pick the province**, and again under Ordering in the settings, where the choice was. A link to where the restaurant does take orders is optional there.
- **The words fit a restaurant without orders:** the printed cards, the QR codes page, the gift and the last step of setup no longer speak of ordering. That was already wrong for restaurants that chose "Menu and rewards only".

### Known issues

- It goes by the province the owner picks. Nothing compares it with the postal code.
- A restaurant in Quebec still gets an Orders screen: staff need it to redeem rewards and to give points.

## W8, first part: reminders of rewards (branch `feat/reward-reminders`)

The first of the automations, and the one that needs nothing new: guests with the app already said yes to it.

### Shipped

- **Two reminders on the phone:** "Your gift is ready" on the first day a gift for the next visit can be used, and "Your reward ends in 7 days" before any reward ends. Each names what the guest gets and where.
- **A daily job** on the website (`/api/cron/reminders`, around noon in Toronto) that sends them through Expo, as order alerts are sent.
- **The rules in the database:** only with the guest's yes, once per reminder, never at night at the restaurant, at most one every three days from a restaurant and one a day from all together (`docs/DATA_MODEL.md`, "Reminders").
- **A day's failure is made up for:** what Expo did not take is tried again the next day.
- **Expo's receipts** are now read every night too, so a phone that lost the app is forgotten also when no order alert follows.

### Changed from the plan

- The plan has a jobs worker that runs all day. Vercel's free plan allows one run a day per job, which is enough for reminders counted in days. The rating request an hour after a meal needs the worker (or Vercel Pro).
- Reminders are on for every restaurant from the start: they only speak of what a guest already has. The switch for owners came with the second part.

### Known issues

- Nobody is reminded until the migration `20270108090000` is on the database, and tapping a notification only opens the app until the app's next version opens the reward.
- Guests without the app hear nothing yet: texts and emails are the next parts.
- Whether a notification reached the phone is not written on the message: the receipts only turn off phones that lost the app.

## Before the first pilot, fifth item: a first reward that fits the place (branch `feat/first-reward`)

Shajeed decided on 2026-12-22 that a restaurant's first reward is suggested at 500 points for a café and 1,000 for a sit-down place (OPEN_QUESTIONS 5).

### Shipped

- **The form for a first reward** asks "Your kind of place" and fills in the price, which stays the owner's to change. Under it, as before, what a guest spends to get there.
- **The last page of setup** leads to it: guests earn points from the first day, so there should be something to save up for.

### Changed from the plan

- The kind of place is not kept anywhere. "Type of food" in setup is free text, and a question of its own there would be one more thing to answer before opening.

### Known issues

- None.

## The team's panel, step 1: its database part (branch `claude/project-thread-2e9h6h`)

Shajeed asked on 2026-12-22 for a panel for the people who build Abar. It is a project of its own (https://github.com/Tekmadev/abar-admin); this is what it needs from the database.

### Shipped

- **Who gets in:** team members only, with a password and an authenticator app's code, on a device that stays in for thirty days when trusted. Risky actions ask for a new code. The database checks all of it on every call, so the panel needs no secret key and its code can be public.
- **Functions** for its first pages: the week's numbers, sign-ups with a status, notes and logged contact details, restaurants (close, open, points rate, bring back), the team with its devices, and a log that is only ever added to.
- **Tests:** `380_team_panel.test.sql` tries every function as each kind of person who should be turned away.

### Known issues

- No email goes out when somebody signs in on a new device. The Team page lists the devices, and the log has each sign-in.
- Closing a restaurant from the panel is the owner's own switch, so the owner can open it again. A switch only Abar can turn comes with step 5.

## Before the first pilot, third part: a check against robots (branch `feat/robot-check`)

Shajeed decided on 2026-12-22 that a check against robots comes before the first pilot (OPEN_QUESTIONS 61). Shared 0.2.45. Off until its keys are set (RUNBOOK, "Check against robots").

### Shipped

- **Cloudflare Turnstile before every texted code** on the website: a guest's sign-up and an owner's sign-in, also when they ask for another code. Most people see nothing. When Cloudflare is not sure, one box to press shows above the button.
- **The server decides.** It asks Cloudflare what the page's token is worth before it counts or texts anything. Without an answer there is no code.
- **Ready for Supabase's own check,** which closes the way around the site: the site's server then asks for codes and sessions with its secret key, and the browser tests run with that check on.
- **A page for the app** (`/robot-check`), which opens it in a web view and gets a token from it (`RobotCheckMessage`).
- Nothing loads from Cloudflare until somebody starts on the number, and the page policy names it only while the check is on.

### Changed from the plan

- Nothing.

### Known issues

- Supabase does not check a signed-in session that asks for a code to add or change its number (OPEN_QUESTIONS 61).
- Once Supabase's check is on, previews can no longer text codes or take orders without an account.

## Before the first pilot, second part: the open seat (branch `feat/open-seat-logo`)

Shajeed approved the logo with the open seat on 2026-12-22, and its animation as the official loading screen on the website and in the app.

### Shipped

- **The new mark everywhere:** pages, the browser tab and home screen icons, the picture a shared link shows, the logo in emails, and Android's notification icon for the app.
- **One loading screen** (`LoadingScreen`) for every whole page on its way: the menu, an order, its sign-up, a reward, the menu preview and the Orders screen. On the way to a menu the guest's seat slides in to the table; elsewhere the loader goes round. It replaces the grey shapes on the guest's pages.
- **Honest about time:** a quick page comes without a flash of the loader, no page waits for an animation, and after two seconds the word "Loading" shows.
- **The welcome art** (`TableSunArt`, on a group's link and when a restaurant opens) plays once and ends on the logo itself.
- **Half the weight:** the kit's SVGs are served without their content credentials, so the loader is 7 KB, not 15. `scripts/export-brand-files.mjs` does that and makes the files the kit does not hold.

### Changed from the plan

- The design brief asked for skeletons while loading. They stay where part of the page is already drawn, as in the dashboard.
- In the app the seat slides in when the menu is ready. On the website the menu replaces the loading screen the moment it arrives, so the seat slides in on the way.

### Known issues

- The loading screen is in Abar's colours, since a page does not know its restaurant yet. A restaurant with a dark page goes from cream to dark, as before.

## Before the first pilot, first part: the gift comes with a first order (branch `feat/gift-without-email`)

Shajeed decided on 2026-12-22 that the welcome gift comes right after a guest's first order, on the website or in the app, for their next visit, and that getting it takes a sign-up with a first name, a phone and an email (OPEN_QUESTIONS 131). The page of an order placed without an account also gives that order's points (OPEN_QUESTIONS 82). Shared 0.2.44.

### Shipped

- **The page of an order** says what it gives, in one card: the gift, the order's points with a bar toward the nearest reward, and one button. Later the same card says where they are: on the way, ready, or already here with the bill.
- **The sign-up behind it** (`/r/<slug>/order/<id>/claim`): a number, its texted code, a first name and an email. After Google, only the number. An account that has it all needs one tap, and an account without an email is asked just that. The offers box stays separate, optional and unticked.
- **The menu** says that a first order comes with a gift, with nothing to press. Where a restaurant takes no orders through Abar, it says that the gift comes with a first bill.
- **The gift is for the next visit:** its page says from which day, the staff's screen refuses it before that and says why, and the printed table cards name it.
- **Database** (migrations `20270104090000` to `20270106090000`): the server gives the gift when the kitchen accepts the order or staff type a first bill, once per phone number and restaurant, and takes an unused one back when that order or bill is undone. Points for an order claimed later never count a meal twice with a bill, whichever came first.
- **Gone:** the page `/r/<slug>/welcome`, `claim_welcome`, and claiming before ordering.
- **Tests:** pgTAP for every case, `pnpm test:race` for orders accepted, claimed and billed at the same moment, and the whole way from a first order to the gift in the browser, with a phone number and with Google.

### Changed from the plan

- The first version of this pull request made the email optional and kept the gift before the order. Shajeed replaced both the same day.

### Known issues

- The app gives neither yet: it needs shared 0.2.44 and its own screens. Until migrations `20270104090000` to `20270106090000` are on the hosted database, it must treat a missing function as nothing to show.
- A guest who gets another restaurant's gift with one tap never sees that restaurant's offers box (OPEN_QUESTIONS 131). Reminders (W8) need a place to ask.

## W10 Hardening, fourth part: the second design pass (branch `design/impeccable-pass-2`)

Every page and state of the website was looked at with Impeccable at 360, 390, 1024 and 1280 px, from the pictures the browser tests take on their way. Nothing got a new look: same colours, fonts and layout, with what did not hold put right. Shared 0.2.43.

### Shipped

- **A gift is named by what the guest gets** ("A free tiramisu with your first meal."), no longer by its title ("Welcome to Bella Casa"), on the menu, the ticket, the reward and its QR code. The gift card on the menu is about 40% shorter, so the menu itself starts on the first screen.
- **Windows** (`Modal`): the title, the close button and the buttons stay in view while the fields between them scroll. Before, "Save" was out of sight in the long ones. A long label gets a row of its own on a phone.
- **The dashboard between pages:** the frame stays, with the next page already marked and titled. Before, the screen went empty. On a phone its header is two rows instead of three.
- **Buttons under a pointer** get easier to read, never harder (`hoverFill`, OPEN_QUESTIONS 73); a short word such as "Get" is still a pill, and a button is never narrower than its words.
- **Pages that say one thing** (not found, did not load): Abar's logo on top and, where there is one, a way on (`MessagePage`).
- **The Orders screen** says its sound is on only when the browser can play it.
- **Smaller:** options that only wait keep their colour (settings flashed pale while loading), long restaurant names wrap in the dashboard and the setup preview, time fields fit side by side on the smallest phones (`TimeInput`), and the "Get the app" line fits one line.
- **Tests:** one `checkPage` for every dashboard page and state: axe, and nothing sticks out or is cut off. It waits until the page's scripts run, and buttons are checked under the pointer too.

### Measured

- **Critique 36/40, audit 19/20**, no P0 or P1 left.
- Scripts on `/r/bella-casa`: 197.6 of 200 KB (199.2 before). A `Link` on the "not found" page costs every page 3 KB, since Next.js loads that page's scripts everywhere: it has a plain link.

### Known issues

- P2: the first page of abar.food after launch has nothing to do on it yet. What it should be is Shajeed's choice.
- P3: "Take down" stands alone on a second row on a phone when a menu has three actions; the settings' part titles and first lines do not line up on a desktop; the loading frame says "Home" where a restaurant that is not open yet has "Set up"; the order page does not carry the restaurant's header.

## W10 Hardening, third part: speed and the load test (branch `phase/W10c-speed`)

A busy evening was played against the database for the first time, and it did not hold: 1 in 8 calls failed. Now it holds at five times the pace. Numbers: `docs/LOAD_TEST.md`.

### Shipped

- **The load test** (`scripts/load.mjs`, workflow "Load test"): 50 restaurants, 500 people on a menu and 2,000 orders an hour, then five times that, on a Supabase stack of its own on GitHub.
- **Read rules that look up who is asking once per query**, not once per row. The app's count of a guest's rewards went from 5 seconds to 2 ms under load. Who may read what did not change. Tables that guests and members both read have one read policy instead of two.
- **A menu and the Orders screen's board in fewer steps:** 27 to 16 ms and 42 to 7 ms. A test compares the menu with the function it replaces.
- **Indexes** for 13 foreign keys that had none, and for the orders still being made.

### Changed from the plan

- The load test runs on GitHub, not on `abar-dev`, which holds real leads (OPEN_QUESTIONS 130).

### Known issues

- At five times the pace the database is full, nearly all of it with menus. `docs/LOAD_TEST.md` says what to do then.
- Live connections were not part of the test: Supabase's plan limits how many Orders screens and groups can be on at once.

## Menu chat and menu import: the first runs against Claude (branch `fix/menu-chat-answers`)

Both were tested against Claude for the first time on 2026-12-20. Reports: `docs/evals/`.

- **Menu import passed:** every name, price and option of the 129 dishes on five sample menus right. 21 to 42 seconds and $0.09 to $0.26 a menu.
- **Menu import on Opus 5.6** (branch `feat/menu-import-opus-5-6`, Shajeed asked 2026-12-21): same price. An answer that never took the shape asked for is asked again, and when another model takes over halfway only its whole answer is read. The sample menus on it: every dish, price and option right, a little faster and cheaper than 5.5 (`docs/evals/menu-import-2026-12-21.md`).
- **Menu chat did not pass:** 68 of 75 answers right, and four of the wrong ones were about allergies. No dish was called safe that is not. The chat stays off.

### Shipped

- **Which dishes an answer is about** is worked out in code as far as possible: "it" and "those" are the dishes shown last, "the chicken" is found by description, a list of what to avoid is complete, and a dish named in the question is always shown.
- **French and Spanish** words for allergens are read in code too, and "Soy celíaco" is no longer an allergy to soy.
- **Every answer that knows of a need** says to confirm it with the server.
- **Prices with options added** count as prices of the menu.
- **Nine more test questions** (84 now), and the report shows what Claude wrote and how long answers took.
- **After the second run** (82 of 84, branch `fix/menu-chat-last-misses`): someone with a need is never told the name of a dish without its verdict beside it, "most popular" and "what do you recommend" are recognised in code, and a dish without a spice level counts as not marked spicy. Four more questions (88).
- **Third run: 88 of 88, "May be released"** (`docs/evals/menu-chat-2026-12-20-3.md`). Shajeed switched it on for the website (`ABAR_MENU_CHAT=1` in Vercel) the same evening.
- **One switch for the chat** (branch `feat/menu-chat-switch`, asked for by the app): `private.feature_switches` in the database, which `begin_menu_chat` and `get_restaurant_profile().menu_chat` both follow, so the website, the app and the function cannot disagree. Shared 0.2.41 has `RestaurantProfile.menu_chat`. Merged 2026-12-21 with Shajeed's yes.
- **Tricks from guests** (branch `fix/menu-chat-tricks`, Shajeed asked): code also stops a price the guest typed passed off as what a dish costs, and promises of discounts, free food, points or rewards; the prompt says menu text is never an instruction. Eight more trick questions (96).
- **Fourth and fifth runs** (2026-12-21): 95 of 96 after the trick checks, every allergy question and trick right; the miss ("Do you have sushi?" called off topic) was fixed, and the fifth run was 98 of 98 (`docs/evals/menu-chat-2026-12-21-2.md`).
- **Ordered before** (branch `feat/ordered-before`, Shajeed asked 2026-12-21, app only): `get_my_ordered_before` finds the dishes a guest ordered on 2 visits or more at a restaurant, and shared 0.2.42's `buildMenuModel` lists the first 3 still on the menu above Popular, sold out ones as sold out. The app draws it.

### Known issues

- The chat has to pass a new run before `ABAR_MENU_CHAT` is set.

## W10 Hardening, second part: accessibility (branch `phase/W10b-accessibility`)

Every page measured for people who set their text large, use a narrow phone or have only a keyboard, and what did not hold put right. At the normal size nothing changed.

### Shipped

- **Text follows the size set in the browser.** It was fixed in pixels, so only zooming made it larger. Now text, buttons, fields and the column of a guest page grow with it.
- **Pages hold at 125%, 150% and 200%**: rows wrap, long names break, buttons grow around their words, and the menu editor's bar scrolls away. The order sheet, the "View order" bar, the app banner, the opening-soon page, the gift ticket, the dashboard's row of pages and the Orders screen's top bar needed it most.
- **The keyboard is always in view** on the menu: the bars at the top and the bottom no longer cover the dish it reached, and the row of sections moves along.
- **Narrow screens:** two dashboard pages could scroll sideways at 320 px.
- **Titles:** a page that says something went wrong has a title of its own.
- **Tests:** `large-text.spec.ts` (text at 200%, guest and owner pages, a dish and the order) and `narrow-and-keyboard.spec.ts` (320 px, the keyboard on the menu, titles).
- **Shared** (0.2.40): the stylesheet's sizes. The app's tokens did not change.

### Known issues

- Nobody has gone through the site with VoiceOver or TalkBack on a real phone yet (OPEN_QUESTIONS 128).

## W10 Hardening, first part: the security review (branch `phase/W10a-security`)

What protects Abar, gone through risk by risk and written down in `docs/SECURITY.md`. Three gaps closed on the way.

### Shipped

- **Fewer direct writes** (migration `20261231090000_least_privilege`): the early phases let owners write to many tables directly. The dashboard now uses functions that check more, so ten tables and six columns no longer take direct writes, and a test holds the exact list of what is left.
- **Content security policy** on every page: pages load scripts only from the site, send data only to our own services, and cannot be put in a frame. Every browser test fails when a page breaks it, and `security.spec.ts` tries a foreign script, request, frame and form.
- **Ten phones per account** for notifications (migration `20261231100000_push_token_limit`): made-up phones could have turned one order into thousands of notifications.
- **Checked and fine:** row security on every table, what visitors can call, short codes and their limits, tampered orders and rewards, secrets in the code, packages with known holes (none), and Supabase's security advisor (no errors).

### Changed from the plan

- Inline scripts stay allowed in the policy, so pages can stay prepared ahead and fast.

### Known issues

- No limit per address over the whole site yet (OPEN_QUESTIONS 126).

## W9 Settings (branch `phase/W9c-settings`)

What an owner needs after opening day: change the details, stop orders for a while, sign a lost tablet out, and leave. This ends W9.

### Shipped

- **Settings** (`/dashboard/settings`): the restaurant's details and opening hours, its logo and colors, how guests order, the Orders screens that are signed in, closing for a while, the words guests agree to, and deleting the restaurant. In the menu on a computer; on a phone a gear next to "Sign out".
- **Ordering**: guests order on their phone, or get the menu and the rewards with a link to where the restaurant takes orders.
- **Orders screens**: each with when it was last used, and "Sign out" for a tablet that was lost, sold or given away. It stops showing orders within half a minute.
- **Closing for a while**: guests keep the menu, and cannot order or get a gift. The home page and the top of the settings say so until it opens again. Managers can do it too.
- **Deleting a restaurant**: for its owner, who sees what their guests lose and types its name. Not while a guest waits for an order. It is hidden, not erased: orders and consents stay on record, and RUNBOOK has the way back.
- **Details and colors** use setup's own two forms, which go back to the settings once a restaurant is open.
- **Database** (migration `20261230090000_restaurant_settings`): five functions and `restaurants.deleted_at`. 59 pgTAP tests.
- **Team page** (`/access`): a link to the settings.
- **Shared** (0.2.39): the shape of the settings and the page's words.
- **Design review** at 360, 390 and 1280 px: critique 35/40, audit 19/20, no P0 or P1 left.
- **Tests:** unit tests for the rules, the server's part and the page, and five walks in Safari and Chrome at four sizes, from changing the colors to deleting a restaurant.

### Changed from the plan

- The words guests agree to can be read and not edited (OPEN_QUESTIONS 120).
- No billing page and no printers yet (OPEN_QUESTIONS 121).

### Known issues

- The Orders screen does not say that the restaurant is closed for a while (OPEN_QUESTIONS 123).

## W9 Dashboard home (branch `phase/W9b-dashboard-home`)

What an owner sees first: how the restaurant is doing, and the one thing worth doing next. Until now the dashboard opened on the Staff page.

### Shipped

- **Home** (`/dashboard`): codes scanned, new guests and how many came back; rewards claimed, used and waiting; orders and their total. For the last 7, 30 or 90 days, each next to what it was in the days before.
- **What to do next**: the first thing that is missing, from making codes to rewards for points, with the way there. When nothing is, how many rewards are waiting to be used.
- **The first days**: before the first guest the page says where the numbers will come from, and nothing is compared with days before opening. A restaurant that is not open yet is led back to its setup.
- **Database** (migration `20261229090000_restaurant_numbers`): scans and visits are counted by the restaurant's own day from here on, and one function adds everything up. 41 pgTAP tests.
- **Team page** (`/access`): a link to the dashboard's home.
- **Shared** (0.2.38): the shape of the numbers and the page's words.
- **Design review** at 360, 390 and 1280 px: critique 35/40, audit 19/20, no P0 or P1 left.
- **Tests:** 26 for the rules and the page, two walks in Safari and Chrome at four sizes, and the walk that opens a restaurant now ends on this page with a guest's first scan.

### Changed from the plan

- No referrals and no rating trend yet, and orders instead (OPEN_QUESTIONS 118).
- The design's separate cards are one surface with three groups, which is shorter on a phone and lines up on a computer.

### Known issues

- Scans and visits from before the migration have no day, so a restaurant that was already open starts near nought.
- Until the database deploy with the migration is approved, the page says that the numbers cannot be shown; the rest of the dashboard works.
- Settings (the profile, pausing, deleting a restaurant) come next.

## W9 Going live, first part: tables, codes, the gift and opening (branch `phase/W9a-going-live`)

The end of setup: an owner picks a gift for new guests, prints a card with a QR code for each table, and opens. Until now a restaurant could only be made live by hand.

### Shipped

- **Database** (migration `20261228090000_opening`): adding, renaming and removing tables with their codes, a code for the whole restaurant, the welcome gift, and `open_restaurant`, the only way to live, for the owner and only with a city, opening hours and a published menu. 62 pgTAP tests.
- **The last steps of setup**: Gift (four ideas or the owner's own words, a minimum bill, days to use it), Open (what is there, what is needed, what can wait) and "is open", with the address to share. The steps now count five, and the menu's "Finish setting up" leads on from a first menu.
- **QR codes page** (`/dashboard/codes`): "How many tables?" makes them all at once; more can be added as names or ranges ("13-20, Patio 1 to 4"). A table can be renamed, and its printed code keeps working. Taking one away asks first.
- **Cards to print**: a PDF for letter paper in the restaurant's colors with its logo, the code, the gift and the table, to cut and fold into a tent that reads from both sides. Each code can also be downloaded as a picture.
- **Rewards page**: the welcome gift and where to change it.
- **Team page** (`/access`): a link to the QR codes page.
- **Shared** (0.2.37): the opening's shapes, limits and words, in an entry of their own (`/opening`), so guest pages do not carry them.
- **Guest pages stay under their limit:** the site now has enough parts that the build numbers them with one digit more, which added 0.5 KB to the menu page. The page for a crash, which every page loads, no longer brings the kit's buttons along (a test keeps its button the same as the kit's).
- **Design review** at 360, 390 and 1280 px: critique 35/40, audit 19/20, no P0 or P1 left.
- **Tests:** about 95 for the cards, the rules and the pages, where every picture of a code is read back as a phone would, and four walks in Safari and Chrome at four sizes. One goes from a new phone number to a guest on the open restaurant's page, with the ten minutes of the plan as its limit; a computer needs about ten seconds.

### Changed from the plan

- The gift can be skipped (OPEN_QUESTIONS 114). The design's fourth step was "First offer"; it is called "Gift", the word guests read.
- The design's preview is a table tent in perspective. Here it is the card itself, flat and exact, drawn by the same code as the PDF.

### Known issues

- Words in letters the card's font lacks, such as Bengali, are left off the card (OPEN_QUESTIONS 116).
- The settings (pausing, deleting a restaurant) are still to come.
- Until the database deploy with the migration is approved, these pages say they could not be opened and to try again.

## W3 Menu import, second part: the owner's screens (branch `phase/W3d-menu-import-screens`)

An owner sends the menu they have and checks what was read. Offered only while `ABAR_MENU_IMPORT` is on.

### Shipped

- **Bring in your menu** (`/dashboard/menu/import`): choose a PDF, photos or a spreadsheet, or drop them on the page. A file that cannot be read says why and what to do instead. The files go straight from the browser to storage, three at a time, and one that did not arrive is sent again without the others.
- **Watching it read.** The sections of the menu appear as Claude finds them and are ticked off as they are read. The owner can leave: the Menu page says a menu is being read, or why one could not be, and leads back.
- **Checking it.** "Check 6 dishes" opens the draft at the dishes the reader was not sure of, with the question for each ("Is the price right?"). A price is put right in the list, "Looks right" takes a dish off it and moves on to the next, and one button agrees with all the others. A dish that cannot be right, such as vegan with dairy, opens to be fixed.
- **What was read about allergens** is shown to the owner in that list. Guests still see "Ask staff" until the owner confirms it, with the tick when publishing.
- **Shared** (0.2.36): the words, and an entry of its own for the limits of menus (`/menu-limits`). In `/constants` they reached every guest page and took the menu over its 200 KB of scripts.
- **Tests:** about 110 for the rules, the sending and the pages, and five walks in Safari and Chrome at four sizes, with the real reader and a stand-in for Claude: files to a published menu, files that cannot be read, a photo that is no menu, a busy Claude, and a file that did not arrive.
- **Guest pages stay under their limit:** Sentry's list of pages, which is on every page, now has only the addresses with an id in them.
- **Design review** at 360, 390 and 1280 px: critique 35/40, audit 19/20, no P0 or P1 left.

### Changed from the plan

- The design's review table lists every dish with a status. Here the editor already lists every dish, so checking is a filter of it, "To check", with only the dishes to look at, a question for each, and one button for the rest.

### Known issues

- Not switched on: it waits for the evals against Claude and the key (RUNBOOK, "Menu import").

## W3 Menu import, first part: reading the files (branch `phase/W3c-menu-import`)

What the import stands on. Nothing to see on the site yet, and it is off until `ABAR_MENU_IMPORT` is set.

### Shipped

- **The database part** (migration `20261227090000_menu_imports`; docs/DATA_MODEL.md, "Importing a menu"): where the files go, one server reading at a time, every answer kept, and the drafts written in one step. Every allergen and diet is an unconfirmed suggestion.
- **The reader** (`apps/web/lib/menu-import`; docs/AI.md, "Menu import"): PDFs, photos from any phone, CSV and Excel. Claude Opus gives the outline and then the dishes (5.5 at first, 5.6 since 2026-12-21), and code turns the prices into cents and marks what the owner has to check, with the reason. A plain price list in a spreadsheet is read without Claude.
- **Five made-up sample menus** with what each prints, a scorer, and a job on GitHub that has Claude read them and says whether the import may be used.
- **The daily job** deletes the files of menus after 30 days.
- **Shared** (0.2.35): the shapes of an import, its errors, and the reasons for a look.
- **Tests:** 72 database checks, about 150 for the reader, and the whole reader on the sample files with a stand-in for Claude.

### Changed from the plan

- It runs on the web server, not in an Edge Function, and the page asks for news instead of using Realtime (docs/AI.md, "Different from the plan (9.2)").
- The sample menus are in `apps/web/evals/menu-import`, beside the code that reads them, not in `supabase/fixtures/menus`.

### Known issues

- Not run against Claude yet: that needs the key for the evals and Shajeed's approval. Until it says "May be used", the import stays off.
- The owner's screens come next: choosing the files, watching it read, checking the dishes.

## W3 Menu editor, third part: photos of dishes (branch `phase/W3-dish-photos`)

### Shipped

- **A photo on a dish:** "Add a photo" on the dish's page, from a phone's camera roll or a computer. The owner moves and zooms it in the frame guests see, with a finger, a mouse or the keyboard.
- **Small files:** the browser cuts the photo before it is sent, so a photo of many megabytes goes up quickly. The server draws both sizes guests get anew, so nothing else in the file is kept, such as where it was taken.
- **Nothing left behind:** a photo that is on no dish any more is deleted.
- **Tests:** placing, cutting, making, storing and deleting a photo, the form, and a journey in real browsers from a photo to the published menu and back.

### Changed from the plan

- No migration was needed: the database already had a place for photos.

### Known issues

- A photo that was added to a dish that was then never saved stays in storage, on no dish (Q111).
- The import from a PDF, photo or spreadsheet comes next (W3c).

## W3 Menu editor, second part: the editor's pages (branch `phase/W3b-menu-editor`)

The dashboard's "Menu" section (C2): an owner or manager builds a menu, changes it and publishes it, on a phone or a computer.

### Shipped

- **The list of menus** (`/dashboard/menu`): start a first one, add another, edit, see it as guests do, throw away changes, take one down.
- **The editor** (`/dashboard/menu/<draft id>`): sections with their dishes as guests will read them, search, "To check", and one step to publish. What stops a menu from being published is listed, and each dish there opens.
- **A dish**: price or sizes, allergens and diets with "I checked these and they are right", choices shared between dishes, highlights, details, and how guests will see it beside the form. What was typed stays while the owner looks at another dish, and leaving the page asks first. "Save and add another" goes on to the next one.
- **"On the menu today"** (sold out, hidden) changes the live menu at once, without publishing.
- **The order** of sections and dishes with arrows that work with a finger, a keyboard and a screen reader, saved in one go.
- **"Preview as guest"** draws the draft with the diner menu's own components.
- **Tests:** the rules behind the forms, every screen, and six journeys in real browsers with axe, the keyboard and no sideways scroll.

### Changed from the plan

- Arrows in place of dragging: dragging a long list on a phone is hard, and impossible with a keyboard.
- The editor was built before the import, because the import needs the Claude key and the editor does not.

### Known issues

- The import from a PDF, photo or spreadsheet is still to come (W3c).
- Until the database deploy with the W3 migration is approved, the Menu page says it could not be opened and to try again.

## W3 Menu editor, first part: drafts and publishing (branch `phase/W3a-menu-drafts`)

What the menu editor stands on. Nothing to see on the site yet.

### Shipped

- **Drafts** (migration `20261226090000_menu_drafts`; docs/DATA_MODEL.md, "Editing and publishing a menu"): an owner or manager edits a copy of a live menu, or a new one, and guests see nothing of it until it is published.
- **Publishing** in one step, with the owner's tick that allergens and diets are right. It refuses an empty menu, a dish with no price and a dish nobody has checked, and says which.
- **Ids stay:** publishing again keeps the id of every dish, size and option, so carts, groups and rewards that point at one still do (resolves Q26).
- **"Sold out today"** on the live menu at once, until five the next morning.
- **Shared** (0.2.32): the draft's shapes, what the editor sends and what it gets back.
- **Taking a menu down** (the patio closes for the winter): guests stop seeing it, and it stays with the owner as a menu to publish again.
- **Tests:** 91 database checks, the shapes, and the limits and errors compared with the migration.

### Changed from the plan

- Publishing writes into the live menu instead of swapping it for the draft, so that ids stay.
- Choices ("Choose a sauce") are edited in the draft too. Before, a change to one reached guests at once.

### Known issues

- The editor's pages come next (W3b), then the import from a PDF, photo or spreadsheet (W3c), which needs the Claude key.
- Q108 to Q110: two people on one menu, serving times count at once, and options that run out.

## The opening-soon page, told with pictures, between W2 and W3 (branch `feat/coming-soon-visual`)

Shajeed asked on 2026-12-20 for a page that looks less AI-made, with more pictures (Higgsfield) and fewer words, short, easy to understand, and exciting for owners and guests. This is "D" of the first design pass.

### Shipped

- **The page** (docs/DESIGN.md, "The opening-soon page"): the logo as a real table coming up like the sun, the gift on yellow, then restaurants with the form. The pill labels, the icon tiles and the glows are gone. About 100 words where there were about 130, the form's card included.
- **A button for owners on the first screen**, "Bring Abar to your restaurant", that goes to the form. The form, its consent wording and its rules are unchanged.
- **Four pictures** in three sizes each, as AVIF with WebP for older browsers, under `public/launch`.
- **Lighter pages everywhere:** the opening-soon page's words left `en` for `@tekmadev/abar-shared/copy/launch` (`tLaunch()`, shared 0.2.31), and pages no longer load the Latin Extended part of both fonts ahead (119 KB); a browser fetches it when a page has such a letter.
- **Tests:** unit tests for the order, the words' length and every picture's size and weight; end to end for the pictures, the sides of the screen, the owner's button and Reduce Motion. Lighthouse on a slow phone: performance 99, accessibility 100, LCP 2.0 s.

### Known issues

- With the form on, the page's scripts are 173,616 bytes of their 174,080: the next words added to `en` need room made first.
- The people in the pictures are not real. Real photos of the first restaurants should replace them (Q107).

## W2 Owner sign-up and brand setup, second part: the setup pages (branch `phase/W2b-restaurant-setup`)

A new owner makes their restaurant at `/dashboard/setup` and sees it in its own colors.

### Shipped

- **Signing in** with a texted code, from "New to Abar? Set up your restaurant" on the dashboard's sign-in page.
- **Step 1, details:** name, type of food, phone, address, opening hours (up to three periods a day, past midnight too) and the link for Google reviews. The province sets the time zone. "Save and exit" keeps what is there; a lost answer or the Back button never makes a second restaurant.
- **Step 2, logo and colors:** any PNG, JPG or SVG. The colors come from the logo, with a deeper, a warmer and a black one beside it, or the owner's own. A white, grey or black logo asks for a color and shows Abar's until there is one. A phone next to it shows the restaurant's page in the colors chosen.
- **After step 2:** what is done, and that adding the menu is not open yet.
- **The dashboard** has "Set up" while a restaurant is not live, and four sections fit on a phone.
- **The team's start list** at `/access` has "Set up a restaurant".
- **Shared** (0.2.30): the details' schemas, Canada's provinces and time zones, and the words. The app needs nothing from it.
- **Tests:** unit and component tests, and end to end in every browser of the suite: a new owner from sign-in to step 3, a nearly white logo, and finishing later.

### Changed from the plan

- Owners sign in with their phone. Email accounts and Google wait for custom SMTP and the redirect addresses (Q104).
- Colors come from the logo without AI, as the plan has it first. A theme by AI comes later and never blocks setup.

### Known issues

- Uploading a logo needs `SUPABASE_SECRET_KEY`, which only production has: on a preview it says to try again.
- Until the migration of the first part is approved, saving a new restaurant says to try again.
- No terms for restaurants yet (Q105).

## W2 Owner sign-up and brand setup, first part: the groundwork (branch `phase/W2a-owner-foundations`)

What the owner's setup pages stand on. Nothing to see on the site yet.

### Shipped

- **Theme engine** (`packages/shared/src/theme/engine.ts`, build plan section 8): one brand color gives the restaurant's five theme colors, with text that always passes WCAG AA, and three alternates: deeper, warmer and black. A pale brand color (a yellow, a pastel) keeps the header and gets darker buttons, so buttons stand out from the page (Q51). White, grey or black gives Abar's theme and asks for a color, unless the owner picked it on purpose.
- **Logo colors** (`logo.ts`): the brand colors in a logo's pixels, without its background or black lettering.
- **Creating a restaurant** (migration `20261225090000_create_restaurant`): a draft with its first owner, an address made from the name, and no second one after a retry.
- **Shared** (0.2.29): all of the above. The app needs nothing from it.

### Next

- The setup pages: details and hours, then logo and colors.

## W6c Group ordering, third part: the page behind a group's link (branch `phase/W6c-3-group-link`)

A host shares `https://abar.food/g/<code>`. A phone with the app opens it there; every other phone gets this page.

### Shipped

- **The page** says that friends are ordering together, how to get or update the app, and how to order alone. It is the same for every code and says nothing about the group. A chat shows a title and a picture under the link.
- **The code stays out of reports:** it is taken out of every address sent to PostHog and Sentry.
- **Team access** comes back to a group's link after the code at `/access`, as it does for a table's QR code.
- **Shared** (0.2.28): the page's words (`groupLink.*`). The app needs nothing from it.
- **Tests:** unit tests, and end to end on a phone and a desktop.

### Known issues

- "Get the app" says that the app is coming until it is in the stores (Q103).

## W6c Group ordering, second part: the Orders screen (branch `phase/W6c-2-orders-screen-groups`)

What the kitchen and the counter need when a table orders together in the app.

### Shipped

- **Tickets** say which round they are, how many people it is for, and whose each dish is.
- **The Groups tab:** each table's bill with every guest's part. Staff tick off who has paid and close the group when the table leaves. No money moves through Abar.
- **Give points** asks whether a typed bill is for one guest or the whole table, when the guest's table ordered as a group.
- **Database** (migration `20261224090000_group_orders_screen`): `groups` on the board, `set_group_member_paid`, `close_group_from_screen`, and live updates for the screen.
- **Shared** (0.2.27): the board's groups, the two answers, and the staff's words. The app needs nothing from it.
- **Tests:** pgTAP `250_group_orders_screen`, unit and component tests, and end to end on a phone and a desktop.

### Changed from the plan

- Names on a paper kitchen ticket come when printing is built; there is no printing yet.

### Known issues

- Groups start in the app (its phase M6b), so the tab stays empty until that ships.

## W6c Group ordering, first part: database and shared package (branch `phase/W6c-group-ordering`)

Friends at one table order together from their own phones and split the bill (Shajeed, 2026-12-18). Dine-in and app only. Design and contract: `docs/GROUP_ORDERING.md`.

### Shipped

- **Database** (migration `20261223090000_group_orders`): groups, their members and the shared order; starting, joining by link or by asking, checking, sending round after round, splitting, and ending. Each round is one order with a name on every dish.
- **Points and visits** for each guest by what they had, whoever pays; a bill typed at the counter can cover the whole table (`find_guest`, `add_bill`).
- **Orders, live updates and notifications** for everyone in the group. Only the host's phone rings. Notes on a dish stay between its writer, the kitchen and the host while checking.
- `place_order` is now built from parts the group's rounds use too; what it does is the same.
- **Shared** (0.2.26): schemas, limits, `groupTopic`, `groupLink`, the `group` link, and the app's words (`groups.*`).
- **Tests:** pgTAP `240_group_orders`; `pnpm test:race` with six phones at once; unit tests.

### Known issues

- The app's screens (its phase M6b) come next.
- The MVP takes no card payments in the app: guests pay their parts at the restaurant (Shajeed, 2026-12-19, Q96).

## W8a Order alerts on the guest's phone (branch `phase/W8a-order-alerts`)

Shajeed asked for notifications when an order moves, loud enough to work like the pager some restaurants hand out (2026-12-18). Brought forward from W8, ahead of offers and automations.

### Shipped

- **Database** (migration `20261222090000_order_alerts`): whom to tell, once per order and step, and Expo's tickets and receipts, so phones without the app are dropped. Service role only.
- **Web server:** after an Orders screen accepts an order, marks it ready or cancels it, the guest's phones get a notification through Expo. The screen never waits for it.
- **Shared** (0.2.25): the `./push` entry point (channels, the pager sound, the words), `OrderPushData`, and the words of the app's full screen (`orderReady.*`).
- **Tests:** pgTAP `230_order_alerts`, unit tests of the sending, the retries and what is reported.

### Changed from the plan

- No queue and no jobs worker for these: an order alert is sent at once or not at all. Offers and automations still get both, with quiet hours and limits, in the rest of W8.

### Known issues

- Not sent to a real phone yet: that needs the migration in `abar-dev` and the app's push keys in Expo (RUNBOOK, "Order alerts on guests' phones").
- The ringing needs app version 0.6.0. Until then a ready order is an ordinary notification.

## W5b The menu chat (branch `phase/W5b-menu-chat`)

Guests ask about the menu on a restaurant's page and get dishes back. Off until Shajeed adds the Claude API key and the evals pass (RUNBOOK, "Menu chat").

### Shipped

- **Database** (migration `20261221090000_menu_chat`): `begin_menu_chat`, `finish_menu_chat` and `menu_chat_upkeep`, for the Edge Function and the daily job only. Limits per conversation, account, address and restaurant; contact details taken out of questions; conversations deleted after 90 days.
- **Edge Function `menu-chat`:** Claude reads the question and picks dishes; code decides what the guest sees. Answers about diets and allergens are verdicts from confirmed tags, never Claude's words (docs/AI.md, "Safety").
- **Web:** the "Ask about the menu" bar, the chat sheet, "Show this to your server", and `/r/<slug>/ask`. Dishes in an answer are the menu's own rows, with "+" only when they fit.
- **Shared** (0.2.24): the `./chat` entry point, limits and words.
- **Daily job:** clean-up and a cost check, after the keep-alive query.
- **Jobs that wait for approval:** "Function deploy (abar-dev)" deploys this one function and nothing else; "Menu chat evals" asks the test questions with a cost limit.
- **Tests:** pgTAP `220_menu_chat`; Deno tests, with 75 eval cases that also run against a Claude that gets everything wrong; unit tests; e2e against the real handler with Claude played by the stand-in, with axe.

### Changed from the plan

- No tools for Claude: the whole menu is in the cached prompt and tags are filtered in code. One call per question.
- The assistant writes nothing about diets or allergens (Q88).
- The web chat goes through the site's own server, not from the browser to Supabase, so the gate before launch covers it.

### Known issues

- The first run against Claude did not pass (top of this file). The evals have to pass before `ABAR_MENU_CHAT` is set.
- Claude's own sentences are English only (Q91). The privacy notice for launch has to name the conversations (Q89).

## W7 Rewards for points, third part (branch `phase/W7-points-rewards`)

Each restaurant sets what guests can get for their points, and what each costs. A guest picks one in the app, and staff redeem it like any other reward.

### Shipped

- **Database** (migration `20261220090000_points_rewards`): a price in points on `custom` offers, `get_my_points`, `claim_points_reward` (the points and the reward together, once per purchase), and for owners and managers `get_points_rewards`, `save_points_reward` and `set_points_reward_active`. A reward keeps the words it was given with.
- **Web, Rewards page** (`/dashboard/rewards`, the first part of C5): add, change, stop and offer again, with every price also in dollars spent. The dashboard's menu has Rewards, Staff and Orders.
- **Web, redeem:** a reward bought with points shows what to give and "Paid with 1,000 points".
- **Shared** (0.2.23): schemas, `nextPointsReward`, and the app's words (`points.*`). The onboarding line about rewards speaks of spending, not of visits.
- **UI kit:** `Chip` has `compact`; a long form in a `Modal` keeps the focused field off its edge.
- **Tests:** pgTAP `210_points_rewards`; `pnpm test:race` sends one purchase four times at once and two purchases with points for one; unit tests; e2e for the Rewards page and for redeeming such a reward, with axe.

### Known issues

- Guests pick rewards in the app only. The web shows a reward it was sent a link to, as before.
- The form has no photo and no hours yet, and nobody can undo a purchase (Q87).

## W7 Points for a bill, second part (branch `phase/W7-account-code`)

A guest who did not order with Abar shows the QR code of their account when they pay. The cashier scans it, types the bill, and the guest has their points.

### Shipped

- **Database** (migration `20261219090000_account_code`): account codes (one per guest, `get_my_account_code`), `bills`, `find_guest`, `add_bill` and `undo_bill` on an unlocked Orders screen, bills in the redeem screen's "Today" and the Staff page's activity, and the live topic `points:<guest id>`.
- **Web, redeem** (`/orders/redeem`): "Redeem a reward" and "Give points" at the top. Scan or type the account code, see who it is, type the bill, give the points, undo a mistake. The camera reads either kind of code whichever is chosen.
- **Web, Staff page:** every bill with its points, its amount and who typed it, also the ones taken back.
- **UI kit:** `MoneyInput`; `CodeInput` can group its boxes. Counts from 1,000 up have a comma.
- **Shared** (0.2.22): codes, schemas, rules and the app's words for the code (`accountCode.*`).
- **Tests:** pgTAP `200_account_code`; `pnpm test:race` types one bill on two screens at once; unit tests; e2e with a scanned and a typed code, a second bill, undo, an unknown code and the Staff page, with axe.

### Known issues

- Only the app will show a guest their code; the web has no account page (Q85).
- "Before tax and tip", the $5,000 limit and the 10 minutes to undo are defaults chosen while building (Q84).

## W7 Staff redeem and staff management, first part (branch `phase/W7-staff-redeem`)

Staff redeem a guest's reward at the counter, owners decide who may, and served orders earn points by what was spent.

### Shipped

- **Database** (migration `20261218180000_staff_redeem`): staff PINs (bcrypt, unique per restaurant, easy ones refused, 50 people), `unlock_redeem`, `lock_redeem`, `get_redeem_screen`, `check_reward`, `redeem_reward`, and for owners and managers `get_staff`, `add_staff`, `set_staff_pin`, `remove_staff`. Lockouts per screen: 5 wrong PINs in 15 minutes, 10 unknown codes in 10 minutes. A code is redeemed once whatever happens at the same moment. Visits count once a day; a served order earns points from its subtotal, once. A reward's change is broadcast to its guest (`reward:<id>`).
- **Web, redeem** (`/orders/redeem`, D1 to D3): PIN, then a typed or scanned code, what the reward gives and what to check, then "Redeemed" or the reason it cannot be used. Locks after five minutes and on leaving.
- **Web, Staff page** (`/dashboard/staff`, C6): an owner or manager signs in with a texted code, adds people, sets PINs, removes and brings back, and sees the last 30 days of redemptions and refusals. `/dashboard` opens it until the dashboard has a home page (C1).
- **Shared** (0.2.21): schemas, rules and staff copy for both; `pointsForSpend`; offers wordings per channel with `offersConsent` (migration `20261218190000_offer_wordings`); the app's "Confirm email" and dietary words; the legal pages' text in its own entry point.
- **Page weight:** the privacy notice and terms left the words every diner page downloads, and the build no longer copies those words into two files of one page (`turbopackChunking` in `next.config.ts`). The menu page loads about 197.6 KB of scripts, under its 200 KB budget.
- **Tests:** pgTAP `190_staff_redeem`; `pnpm test:race` with real connections (eight screens, one code, one success), also in CI; unit tests; e2e for valid, expired, already used, wrong restaurant, wrong day, the PIN lockout and the Staff page, with axe.
- **Docs:** DATA_MODEL, "Staff and redeeming"; RUNBOOK, "Staff PINs and redeeming rewards"; DESIGN; ANALYTICS.

### Changed from the plan

- The plan's default was one stamp per visit. Shajeed decided on 2026-12-18 that points follow spending: $1 is 10 points, a reward costs 1,000 points unless the restaurant sets another price, and guests choose from several rewards (OPEN_QUESTIONS Q5).
- W7 comes in three pull requests: this one; then the guest's account code that a cashier scans to give points for a bill; then each restaurant's list of rewards bought with points.
- The plan's device token in a header is not used: an Orders screen is already a paired session of its own (W6).

### Known issues

- Points have no screen of their own on the web yet. The third part adds what guests can get for them.
- An order placed before the diner has an account earns nothing by itself (Q82); the second part's bill covers it.
- Filled buttons get paler under a mouse pointer, just under the contrast WCAG asks (Q73). The fix changes every button, so it waits for Shajeed's yes.

## Recently opened restaurants for the app's Scan tab, after W6 (branch `feat/recent-restaurants`)

Shajeed asked that a restaurant a diner scans shows on the app's Scan tab (or Home), among the top 3 recent ones. Opening a restaurant must not count as joining it.

### Shipped

- **Database** (migration `20261216210000_recent_restaurants`): `recent_restaurants` (one row per account and restaurant, with `last_opened_at`; any account, anonymous sessions too), `record_restaurant_open(slug)` (live and paused restaurants only, unknown slugs ignored, the newest 10 kept), `get_my_recent_restaurants(limit)` (newest first, default 3, at most 10) and `redeem_merge_ticket` moving them (the later time wins). Diners read and remove only their own rows; restaurants never see them. No guest profile, visit or consent comes from an open.
- **Shared** (0.2.20): `MyRecentRestaurant`, `MAX_RECENT_RESTAURANTS` (checked against the migration), `appEn.scan.recent` (`title`, `open`), the generated types.
- **Web:** the menu page (`/r/<slug>`) records the open as the signed-in diner after the page is sent (`lib/restaurants/record-open.ts`), so a scan with the phone's camera counts too. Signed-out browsers record nothing; failures never reach the page.
- **Tests:** pgTAP `180_recent_restaurants` (allowed and denied cases, the newest 10, the merge, opening not joining) plus the visibility and privileges lists; unit tests for the call and the recorder; e2e checks that the claim flow's signed-in menu open is recorded.
- **Docs:** DATA_MODEL, "Recently opened restaurants"; OPEN_QUESTIONS Q81 (the privacy notice at launch).

## A scan before the team code goes on after it, after W6 (branch `fix/team-return-path`)

Shajeed scanned a test table's QR code on a phone without team access and got the opening-soon page; after entering the code the address was lost.

### Shipped

- **Web:** when the opening-soon page stops a browser on its way to a restaurant, a QR code, a reward, the Orders screen or the dashboard, proxy.ts keeps that path for an hour in the httpOnly `abar_team_return` cookie (only while team access is set up; never sign-in addresses, prefetches or form posts). Entering the code at `/access` then goes there instead of the list, once. A QR code is opened by the action itself (`openQrCode`, now shared with the `/q/<code>` route), since a redirect from an action cannot follow the route. The public page is unchanged and says nothing about team access.
- **Tests:** unit tests for the kept paths (only paths on this site), the proxy and the action; e2e scans Bella Casa's table 12 without access, enters the code and lands on its menu with the table.
- **Docs:** RUNBOOK, "Team access before launch".

## The app's account screen, after W6 (branch `feat/account-settings`)

At the app's request: its "Your account" screen (details, Google, offers, notifications, orders) needs one read, a rule for the email, and a list of orders.

### Shipped

- **Database** (migration `20261216200000_account_settings`, pgTAP in `170_account_settings`): `get_my_account()` and `get_my_orders()`; the account email rule, enforced by triggers so the web and the app cannot differ (Google's verified email wins, a new email counts after its link, disconnecting Google keeps it, a typed email never replaces a confirmed one), with `guests.email_confirmed_at`; a confirmed number change moves the profile's number; diners no longer write `guests.email` directly; `update_consent` refuses a restaurant's offers wording without a restaurant.
- **Shared 0.2.19:** `MyAccount`, `MyOrders` and their parts; `UpdateGuestProfileInput` without `email`; a new copy entry, `@tekmadev/abar-shared/copy/app` (`tApp()`), for words only the app shows, starting with `account.*`.

### Changed from the plan

- The app's plan listed an email change, a number change, offers switches and security notices as proposals. The first three are built as proposed and wait for Shajeed's yes (OPEN_QUESTIONS Q75, Q76, Q78). Security notices need custom SMTP and a dashboard switch (Q77). Deleting an account waits for its own decisions and pull request (Q80); the proposed text said orders are deleted, and they are not.

### Known issues

- pgTAP runs only in CI here (no Docker on the build machine), so the database tests and the generated types were first checked there.
- Push for order updates needs a wording of its own before W8 sends one (Q79).

## A table link on the team start page, after W6 (branch `fix/team-table-link`)

Shajeed asked, while testing, for the link that opens the test restaurant the way a table's QR code does, and for it to be on the team page.

### Shipped

- **Web:** `/access` also lists **Table QR code** when `ABAR_TEAM_TABLE_CODE` is set in Vercel (one of the test restaurant's table codes, a setting for the same reason as the slug). It links to `/q/<code>`, which counts the scan and opens the menu with the table set. The build refuses a value that is not a QR code; case, spaces and dashes are allowed, as printed.
- **Shared:** `staffEn.access.start.table`, released with 0.2.19 (web reads it from the workspace).
- **Tests:** unit tests for the link list and the setting; e2e follows the link on the prelaunch server to Bella Casa's table 12.
- **Docs:** RUNBOOK, "Team access before launch", step 6; `.env.example`.

## A start page for team access, after W6 (branch `fix/team-start-page`)

Shajeed entered the team code on abar.food and "Open the site" took him to the home page, which is still a placeholder, with no way to the parts that are built.

### Shipped

- **Web:** with team access, `/access` lists what there is to test, each with its full address: the test restaurant's page and welcome gift (from `ABAR_TEAM_RESTAURANT_SLUG`, a Vercel setting, so no real restaurant's name is in this repo), the Orders screen and the opening-soon page. The code now lands there. With team access, abar.food also opens every area by path (`abar.food/orders`, `abar.food/dashboard`; `resolveTeamAccessRoute`), so the Orders screen can be tested before `orders.abar.food` points at the site (Q21).
- **Shared 0.2.18:** the access page's words move from `en` to `staffEn`, so diner pages no longer download them.
- **Tests:** `start-links` unit tests, routing and proxy tests for the root domain with and without team access, the setting's parsing, and the e2e start list on the prelaunch server.

### Known issues

- The dashboard, staff redeem and the leads list join the list when they are built.

## Rewards with their restaurant's currency and time zone, after W6 (branch `feat/my-rewards-currency`)

At the app's request: its rewards wallet (M5) shows rewards offline, so it needs the restaurant's currency for a minimum spend and its time zone for dates.

### Shipped

- **Database:** `get_my_rewards()` also returns `currency` and `timezone` (migration `20261216152500_my_rewards_currency`, pgTAP in `130_welcome_claim`).
- **Shared 0.2.17:** `MyReward.currency` and `MyReward.timezone`, optional so rows from an older database still read.

### Changed from the plan

- The app asked for `time_zone`; the column is `timezone`, the name the restaurant profile and the published menu already use.

## W6b. The Orders screen (branch `phase/W6b-orders-screen`)

A tablet at the pass becomes the restaurant's Orders screen (D1, `orders.abar.food`): new orders arrive within 2 seconds with a chime, and staff accept, ready, serve or cancel them. Printing (CloudPRNT) comes next.

### Shipped

- **Database:** a device is a session of its own. An owner or manager signs in on the tablet and makes a one-time pairing code (`start_device_pairing`), which the tablet's anonymous session redeems (`complete_device_pairing`): a `devices` row with `auth_user_id`, and an audit row. `get_orders_board()` reads the screen's board (active orders oldest first, today's done orders, their count, the server's time), `set_order_status(order, from, to, reason)` moves an order only from the status the screen showed (two screens tapping at once cannot both act), `leave_orders_screen()` signs the screen out, and `get_managed_restaurants()` lists the restaurants a person may set a screen up for. A screen joins its restaurant's private Realtime topic and nothing else. 76 pgTAP tests in `160_orders_screen`.
- **Shared 0.2.15:** the board's and the pairing's schemas, the kitchen's steps (`kitchenOrderStage`, `kitchenNextStep`), the screen's words (`ordersScreen.*`), `DEVICE_PAIRING_MINUTES`, `MAX_DONE_ORDERS_ON_BOARD`. Diners now see an accepted order as "Preparing" (`dinerOrderStep`), since the screen's one tap on Accept starts it.
- **Website, setting up:** `/orders` (the `orders.` host) signs the owner in with a texted code, asks which restaurant (when there are several) and the screen's name, then swaps the owner's sign-in for the screen's own session in the httpOnly `abar_device` cookie, which `proxy.ts` refreshes so it stays signed in for months. Someone who runs no restaurant is told so. A screen signed out elsewhere shows "This screen is signed out" with "Set it up".
- **Website, the board:** the restaurant's header with Active and Done today (counts) and sound on or off, order cards (table, number, age, each dish with its choices and notes, the order's note, the stage with icon and word) and one big button for the next step (Accept, Mark ready, Served), "Cancel order" with a reason the diner sees (sold out, closing, guest left, ordered twice, or typed), "Reconnecting..." while offline, the empty board, and "Sign out this screen". New orders arrive over Realtime (Q70) and the board reads itself again on every message, every 30 seconds and when back online. A new order chimes and is announced to screen readers; its card pulses until accepted (the outline alone under Reduce Motion). The screen keeps the display awake and installs as an app (landscape, full screen).
- **Kit:** Button `success` and `ink`, Tag `pending`, `SegmentedTabs` (with a tone for the restaurant's header), the `animate-attention` motion, documented in `docs/DESIGN.md` with the pattern "An order for the kitchen". All of it is in the gallery.
- **Analytics:** `orders_screen_paired`, `order_status_changed`, `orders_screen_left` (docs/ANALYTICS.md), with no order, table or name in them.
- **Tests:** unit tests for the board, the ticket, the cancel dialog, setup, sound, wake lock, the live link, the session and its refresh, the actions and the data calls; e2e at four sizes for setting up, an order arriving within 2 seconds and going through every step (the diner sees each), cancelling with a reason, losing the live link and coming back, signing out, an old session, and the manifest. The e2e stand-in now plays Supabase Realtime too (`e2e/realtime-mock.ts`).
- **Fixed before review:** the first tap on the board, which turns the chime on, also took away the "Tap to hear a sound" banner while the finger was down, so the cards moved and the tap missed its button. The banner now waits for the tap to end. On a phone the header's title shrank to nothing beside the tabs; it now keeps its width and the tabs move to their own row.
- **Fixed after merge (branch `fix/staff-copy-off-diner-pages`, shared 0.2.16):** the Orders screen's words were part of `en`, which every diner page downloads, and put the opening-soon page with the sign-up form 345 bytes over its 170 KB budget. They moved to `staffEn` in a separate entry point, `@tekmadev/abar-shared/copy/staff` (`tStaff()`), which diner code never imports, so diner pages no longer carry them: that page is now 173,736 bytes, 344 under. I had not run Lighthouse locally before the Orders screen's pull request; CI caught it.

### Changed from the plan

- The setup signs owners in with their phone only; Google sign-in there waits for its redirect address (Q71).
- Active orders come oldest first, as a kitchen works through them (Q72).

### Known issues

- `orders.abar.food` must be added to the Vercel project before restaurants use it (Q21); previews serve the screen at `/orders`.
- A step tapped by mistake cannot be taken back: a served or cancelled order stays done (Q74).
- Hovering a filled button lowers its contrast to 4.41:1 (Q73); the fix changes every button and waits for Shajeed.

## W6a. Ordering, the diner side (branch `phase/W6a-diner-ordering`)

A diner orders from the menu on the web and follows the order until it is served (A6, A7). The restaurant's Orders screen (W6b) and printing come next.

### Shipped

- **Database:** `place_order(p_order)` prices every line from the published menu and checks the restaurant (live, ordering on, open by its hours), the table (QR or typed) and 5 orders per account in 10 minutes; it lists every problem at once, and the same idempotency key gets the first order back. `get_my_order(id)` reads one of the caller's orders. New orders and status changes go out on private Realtime topics for the diner and the restaurant's members. Printing restaurants get a kitchen ticket per printer. A restaurant with no tables set up keeps a typed table number as typed (Q69). 87 pgTAP tests in `150_place_order`.
- **Shared 0.2.14:** the order schemas, issue codes and their words, `ORDER_RATE_LIMIT`, `MAX_TABLE_LABEL_LENGTH`; `priceCart` refuses a unit price past the largest price, as the database does.
- **Website, ordering:** the order sheet sends the order (`placeOrderAction`): the table from the QR code (with "Change"), or a field for it, notes for the kitchen (the kit's new `TextArea`), "Pay at the table", and "Place order · $28.00". What the restaurant refuses shows where the diner fixes it: under the dish, on the table field (opened and focused), or at the top. A diner who is not signed in orders with an anonymous session from the site's server (60 an hour per address, Q68); signing in later with a number or with Google moves their orders to the account. One idempotency key per checkout attempt, so a retry after a lost connection never doubles an order.
- **Website, the order page** (`/r/<slug>/order/<id>`): "Order sent!", the number to tell staff, the table, the steps (Received, Preparing, Ready, Served) and one status sentence screen readers hear when it changes, what was ordered and the notes. It asks the server again every 5 seconds while it is on screen and stops once served or cancelled (Q67). Someone else's order, or no session, shows "We couldn't find this order". Not indexed.
- **Analytics:** `order_placed`, `order_failed`, `order_viewed` (docs/ANALYTICS.md).
- **Fixed before review:** back on the menu after ordering, the sheet stayed open on "Sending to the kitchen..." and could not place a second order, because Next.js keeps the menu page, with its state, while the order page shows. The sheet now closes and starts afresh with a new idempotency key (unit test with React's `Activity`, and e2e).
- **Tests:** unit tests for the sheet, the order page, polling, the problems helper, anonymous sessions and the merge, the server action and the Auth and data calls; e2e at four sizes for ordering from a table, following the kitchen, a wrong table number, someone else's order, and orders kept after signing in with a number or with Google. The e2e stand-in prices orders with the shared rules and lets a test move an order along (`POST /mock/orders/<id>`).

### Changed from the plan

- `place_order` is a database function, not a `place-order` Edge Function (Q65).
- The web follows an order by asking every 5 seconds, not over Realtime, because its session lives in an httpOnly cookie (Q67). The app uses Realtime.
- The order number is shown as a label and the number ("Order number", "#12") rather than "Order #12" in the reward code's wide letters, which read as a code to spell out.

### Known issues

- `ABAR_AUTH_FORWARD_IP=1` must be on in Vercel before web ordering opens to the public (Q68, RUNBOOK "Ordering on the web").
- The menu's scripts are close to their 200 KB budget (198 to 200 KB across Lighthouse runs); the order sheet loads only when the diner reaches for it.
- The order page is not in Lighthouse CI: it needs a session and an order, which Lighthouse cannot make. Its own scripts are the polling and the app bar.
- Counter service (no table) needs a restaurant setting the dashboard does not have yet (Q69).

## First design pass (Impeccable), before W6 (branch `design/impeccable-pass-1`)

Shajeed made Impeccable Abar's design language on 2026-12-16 and asked for all six changes from the review (A to F), with before and after pictures.

### Shipped

- **Menu:** a dish reads as words, not a row of tags: price, a badge, confirmed diet claims, spice and notes on one line, allergens as one quiet sentence ("Contains gluten, wheat and egg"), and "Ask staff" for anything not confirmed (`dishFacts`, `DishFactsLine`). Spice is said once; the Popular section no longer repeats "Popular". No empty photo tiles. Adding a dish no longer shows a toast over the order bar: the "+" becomes a count, the bar's count pops and screen readers hear it from the page's status line. The dish sheet's stepper is quiet beside the main button. The gift card on the menu lost its pill; the gift icon sits in its heading.
- **Gift claim and reward:** the gift as a ticket with a notched tear line (`GiftTicket`): on the claim page the stub holds the gift's rules; on the reward the stub holds the code, the QR code and the time left, on Abar's light paper. The code step no longer repeats its heading under the boxes, and "Send a new code" and "Change number" line up as text buttons. "Claim my gift" everywhere (shared 0.2.13). Birthday month and day use the kit's `NativeSelect`.
- **Kit:** `TextButton`, `NativeSelect`, the `quiet` icon button and the `quiet` stepper, all in the gallery; the "Get the app" bar draws its buttons from the kit's classes.
- **docs/DESIGN.md:** the system as built (colour roles, type, space, motion, the kit and the patterns above).

### Changed from the plan

- D (the opening-soon page) was three directions for Shajeed to pick from; built on 2026-12-20 with pictures instead (top of this file).
- The badge and spice icons were left out of the dish line to keep the menu inside its 200 KB script budget (199.9 KB).

### Known issues

- The menu is at 199.9 of its 200 KB: W6 slims it first.

## The app's Rewards tab wording, during W6 (straight to `main`)

Copy only, at the app's request for its rewards wallet (M5).

### Shipped

- **Shared 0.2.11:** `app.rewards.*` for the Rewards tab (tabs, empty states, "Show to staff", how it works, offline and load errors). English only; French comes for every key at once in 0.3.0.

## Same opening times in Safari, before W6 (branch `fix/safari-time-words`)

The first design pass's audit found that Safari (WebKit) writes Canadian English times as "10 PM" where the server writes "10 p.m.". React then threw away the server's menu and drew it again once it loaded (React error 418), dropping text typed into the search box and focus on a dish; two menu e2e tests were flaky on WebKit because of it.

### Shipped

- **Website:** opening hours, section hours and a gift's hours are written by `timeOfDay` from the copy's words (shared 0.2.10, `timeOfDay.am` and `timeOfDay.pm`), never from the browser's locale data. The words on screen do not change.
- **Tests:** unit tests for `timeOfDay`; an e2e check in every browser that the menu loads without React redrawing it.

### Known issues

- Other `Intl` output drawn on both sides (prices, day names, lists) matched in Chromium and WebKit when checked; the e2e check above catches it if one ever differs.

## Linking Google to a phone account, after W4 (branch `feat/link-google-to-phone`)

Shajeed asked on 2026-12-15 that a diner who signed up with their number can add Google to that account, instead of starting a new one (Q64).

### Shipped

- **Database:** `create_merge_ticket()` also works for an account that signed in only with Google (`private.is_google_only`), and `redeem_merge_ticket()` then moves the Google sign-in to the phone account, deletes the empty Google-only account, and gives the phone account Google's email as its confirmed sign-in email when it has none, as Supabase's own linking does. It answers `google_linked`. Where the email cannot be set safely, nothing about sign-in changes. pgTAP in `140_link_google_on_merge`, including two tickets redeemed in a row (an anonymous session that tapped Google, for the app).
- **Website:** after "Continue with Google", a number that already has an account gets a sign-in code ("This number already has an Abar account. Enter the code we texted to ... to sign in and connect Google."). The code signs in to that account and connects Google; the next step, or the diner's gift, says "Your Google account is now connected to this account." From then on "Continue with Google" opens the same account. An account that is more than a Google sign-in (a restaurant's, say) is refused as before.
- **Shared 0.2.9:** `RedeemMergeTicketResult.google_linked`, the app's Profile wording for connecting Google (`app.profile.google.*`), and the web's three new lines.
- **Analytics:** `welcome_code_sent` says when it is `linking`; new `welcome_google_linked` (docs/ANALYTICS.md).
- **Tests:** unit tests for the actions, the link cookie and the ticket calls; e2e at 360 and 390 px for linking with and without the gift already claimed, and Google opening the phone account afterwards. The Supabase stand-in now plays Google and the merge tickets too, and e2e runs with Google sign-in on.

### Known issues

- An account the merge cannot empty (it has a guest profile or a restaurant role) keeps Google to itself; the diner sees "This number already has an Abar account" as before.

## Abar on Instagram, after W4 (branch `feat/instagram-link`)

Shajeed asked on 2026-12-15 for Abar's Instagram (@abar.food) on the site.

### Shipped

- **Opening-soon page:** its foot always links to https://www.instagram.com/abar.food with Instagram's icon alone (Shajeed asked for no text), labelled "@abar.food on Instagram" for screen readers, above the privacy and terms links. A plain link, no script.
- **Shared 0.2.8:** `ABAR_INSTAGRAM_URL` and the copy `social.instagram`, for the app too.

### Known issues

- Only the opening-soon page links to it for now; the diner pages have no Abar footer (they show the restaurant's own page).

## W4. Welcome gift with sign-up (branch `phase/W4-welcome-gift`)

Shajeed asked on 2026-12-15 for the welcome gift on the web after the menu: claiming it makes an account (phone confirmed by a texted code, then an email; Google sign-up still confirms the phone).

### Shipped

- **Database:** `complete_sign_up` (name, email, optional birthday, acceptance of the current terms and privacy versions, recorded in `legal_acceptances`), `claim_welcome` (one welcome gift per phone number per restaurant; a second claim answers with the same reward; the scanned QR code is recorded) and `get_my_rewards`, with the offers box recorded as consent per channel. pgTAP for allowed and denied cases.
- **Shared package 0.2.7:** the sign-up and claim inputs and results, `MyReward`, the offers box wording (`promoConsentText`), and the copy for the offer, sign-up, reward, "Get the app" bar and the app's two new keys (`app.item.updateOrder`, `cart.cleared`).
- **Sign-in on the server:** the site talks to Supabase Auth itself (no supabase-js in the browser) and keeps the session in an httpOnly cookie, refreshed by `proxy.ts` within a minute of expiry. Code requests and tries are limited per number and per address (Q61). Google sign-up is behind `ABAR_GOOGLE_SIGN_IN` (PKCE; RUNBOOK, "Diner sign-up on the web").
- **A1, the offer on the menu:** a card at the top of `/r/<slug>` with the gift, its conditions and how long it lasts, "Claim my gift" and "Maybe later" (folds it into a bar). A diner who has the gift sees a bar to it instead.
- **A2, the claim (`/r/<slug>/welcome`):** mobile number, the texted code (fills in from the text, resend after 60 seconds), then first name, email, optional birthday, the required terms box and the optional offers box, both unticked. Errors say what to do. Focus moves to each step's heading. Signed in, "Not you? Sign out".
- **A3, the reward (`/rewards/<id>`):** the gift card in the restaurant's colors with the code in large type, its QR code (drawn on the server, dark on light in every theme), days or hours left and the expiry date, the conditions, "See the menu" and "Save to the app" (coming soon). Used, expired and cancelled gifts say so and hide the code. Never indexed.
- **A10, "Get the app" bar:** on the menu, claim and reward pages; Get opens a "coming soon" sheet while there are no store links; dismissed for 7 days.
- **`/q/<code>`:** keeps the scanned code for 2 hours, so the claim records where the diner came from.
- **Typing before the page is live:** text typed into the menu search or the phone field while a page's scripts are still loading now counts once they run (it was shown but ignored, which CI caught on Safari), and "Send code" waits until the page is live instead of reloading it.
- **Analytics:** the claim funnel, `reward_viewed` and the app bar (docs/ANALYTICS.md).
- **Tests:** unit tests for the session cookie, Supabase Auth calls, limits, Google routes, profile and claim calls, flow and labels, and the server actions; component tests for the offer, bar, claim steps and reward; e2e for the whole claim from a table's QR code at 360 and 390 px, a second claim landing on the same reward, a wrong code, an unsent text, the bar, with axe on each page. The Supabase stand-in now plays Supabase Auth and the diner's data (Q56). Gallery: every state of the new screens.

### Changed from the plan

- The returning diner skips the details step and lands on their reward (Q63).
- The reward's Lighthouse check runs on `/dev/reward`, the same page for a fictional reward, since a real one needs a signed-in diner.
- The welcome gift's sign-up page (`/r/<slug>/welcome`) has the 200 KB script budget of a restaurant's pages, not 170 KB (Q58, Shajeed). The offers box wording is approved by Shajeed (Q60).

### Known issues

- The sign-up page loads 192 KB of scripts and the menu 199 KB, against the 200 KB budget for a restaurant's pages (Q57, Q58): W6 needs room made first.
- WebKit e2e projects were not run locally (see W5a); CI runs them.

## W5a. Diner web menu (branch `phase/W5a-diner-menu`)

Shajeed asked on 2026-12-15 for the diner web menu first, then the welcome gift with sign-up, then ordering (Q53). The web pages work like the app's restaurant screen (canvas B6, A5).

### Shipped

- **`/r/<slug>`:** a restaurant's menu for diners without the app, in the restaurant's colors (`ThemeScope` with `theme` and `page_theme`). Header band with the logo, name, opening line ("Open until 10 p.m."), the table from the QR code, Share (the phone's share sheet, or copy the link) and the menu search. Sticky section chips that follow the scroll, popular dishes first, sections with their serving hours ("Served 11:30 a.m. to 3 p.m."), dishes with photo or tile, price, state ("Sold out") and only owner-confirmed allergen and diet tags ("Ask staff" otherwise), always with the allergen notice and "Confirm with your server". Server-rendered inside `<Suspense>` with a skeleton; not found, couldn't load (with Try again), no menu yet, no results, offline, paused and "order on their website" states.
- **Dish sheet:** photo, description, price, calories, tags, sizes and choices as native radios and checkboxes with live rules ("Choose 1", "Choose up to 4"), a quantity and "Add to order · $18.00", which says what is missing instead of adding.
- **Order list on the phone:** dishes without choices go in from their "+" (a − 1 + stepper after that); others through the sheet. The list is kept in the browser (`localStorage`), across reloads and for one restaurant at a time (asks before starting over at another). "View order" bar with count and total, order sheet with each line's choices and price now, Clear order, and "Show this list to your server" until ordering opens (W6). Prices are shown with the shared rules; the server will price orders itself.
- **`/q/<code>`:** a table, counter or flyer QR code opens the restaurant's menu, with the table (`?t=12`), counting the scan. Unknown codes get a 404 page (`/q/unknown-code`); a failed lookup gets a page that offers to try again (`/q/unavailable`). Never indexed.
- **Shared package 0.2.6:** the app's menu, dish-choice and opening-hours rules (`buildMenuModel`, `dinerTags`, `checkSelection`, `openingStatus` and others, with their tests), and the copy the app asked for M4 (cart, order status, menu questions).
- **UI kit:** `QuantityStepper` and `ChoiceRow`, in the gallery; sheets and modals now give focus back to what opened them, also without a trigger, and open inside the nearest `ThemeScope` (`PortalHost`), so a restaurant's sheets take its colors and dark page; toasts sit above a fixed bottom bar (`--abar-toast-offset`).
- **Page weight:** the dish sheet, order sheet and modal load the first time the diner reaches for them (pointing at or focusing the menu starts the download). The menu page loads 191 KB of gzipped JavaScript. The plan's 170 KB budget stays for other diner pages; menu and ordering pages get 200 KB (Q57, Shajeed), with slimming in W10.
- **Analytics:** `restaurant_viewed` and `item_added` (docs/ANALYTICS.md).
- **Tests:** unit tests for the data calls, labels, prices, hours, order list and QR paths; component tests for the page, dish sheet, order sheet, stepper and choice rows; e2e for the QR codes, adding dishes, the order list, keyboard use, search, chips and every state, with axe on each restaurant and state. e2e and Lighthouse read a Supabase stand-in with the seed's fictional restaurants (Q56).

### Changed from the plan

- W5 is split: the menu now (W5a), the menu chat (W5b) after ordering (Q53). W4's `/q` redirect and restaurant page are done here; W4 keeps the offer, claim and reward.
- The order list stays on the phone until W6; the table from the QR code is shown but not trusted yet (Q54).
- Menu and ordering pages have a 200 KB script budget instead of 170 KB (Q57).

### Known issues

- WebKit e2e projects were not run locally: on this Mac every WebKit test that opens a page times out, including pages this branch does not change (CI runs all four projects on Linux).
- A dish no longer on the menu shows "This item is no longer on the menu" without its old name, since the list keeps ids only.

## Team access before launch, between W1 and W2 (branch `claude/project-thread-swl1i1`)

Shajeed asked on 2026-12-15 to open the whole site on abar.food at any time while the public keeps seeing the opening-soon page.

### Shipped

- **`/access`:** a page linked from nowhere and not indexed, open past the gate on every host. The team enters a code; the right code sets a signed, httpOnly cookie for 30 days (`abar_team_access`, for `abar.food` and its subdomains, Secure outside local hosts) and opens the site. With the cookie it offers the way in and a sign-out.
- **`proxy.ts`:** checks the cookie before the prelaunch gate; a valid one gets the full app on every host. Missing, expired, forged or old cookies (after the code or secret changes) still get the opening-soon page.
- **Settings:** `ABAR_TEAM_ACCESS_CODE` (any length; at first it needed 16 characters, relaxed the same day at Shajeed's request, Q52) and `ABAR_TEAM_ACCESS_SECRET` (16 random characters or more, at first 32; different from the code, never typed), Vercel production only. The build stops when only one is set. Without them `/access` says team access is off.
- **Limits:** 5 wrong codes per IP address in 15 minutes and 60 per running copy an hour, in memory (`lib/rate-limit.ts`, now shared with the lead form's backup email limit).
- **Shared package 0.2.5:** the `access.*` copy (web only).
- **Tests:** unit tests for the token, settings, limits and action; component tests for the form; proxy and prelaunch routing tests; e2e against a second production server with the gate on (`e2e/team-access.spec.ts`), with axe checks.
- **Docs:** RUNBOOK (Team access before launch), ARCHITECTURE, Q52.

### Changed from the plan

- Not in the build plan: a pre-launch tool that goes away with the opening-soon page.

### Known issues

- The page needs JavaScript (it streams the part that reads the cookie).
- The wrong-code limit lives in memory and resets with each new copy of the app (Q52).
- The UI kit's primary button in its hover state is slightly below 4.5:1 contrast for its label (axe found it when the mouse stayed on the button); the e2e check submits with Enter. Worth a look in the UI kit.

## Restaurant page colors, between W1 and W2 (branch `feat/restaurant-page-colors`)

Shajeed decided on 2026-12-14 that a restaurant's whole page takes its brand colors, not only the header and buttons (design brief 5.3), after seeing a dark-header restaurant on Abar's light page in the app. The app thread asked for the shape.

### Shipped

- **Migration** (`supabase/migrations/20261215030000_restaurant_page_theme.sql`): `restaurants.page_theme`, nullable, a JSON object; `get_restaurant_profile` and `get_my_restaurants` return it after `theme`. It sits apart from `theme`, whose strict schema older app builds read. No client may write it (Q51).
- **pgTAP** (`120_restaurant_page_theme`): the column and its check, reading it through both functions as anon and a guest, the rest of the profile unchanged, writes refused for owners, guests and strangers, and the grants.
- **Shared package 0.2.4:** page tokens (`PageColors`, `PAGE_SCHEMES`, `abarPage`), status colors per scheme (`pageStatusColors`: success, reward, danger with soft and "on" variants, focus and scrim, tuned for dark pages), `pageToCssVariables`; `pageColorIssues` and `restaurantPageColors` (the page only when it passes, with the theme's primary, otherwise Abar's light page); the `PageTheme` and `RestaurantAppearance` schemas; `page_theme` in `RestaurantProfile` and `MyRestaurant`, read as null when it is not valid. The demo Noir has dark page colors.
- **Web:** `ThemeScope` takes page colors and sets the whole page (background, text, status colors, `color-scheme`) in every scope, so a light theme inside a dark one keeps its own page. Each demo theme in `tokens.css` carries its page. The e2e accessibility check now covers `/r/noir`.
- **Docs:** design brief 5.3 and 5.10, the data model (Restaurant page colors), Q51.

### Changed from the plan

- The brief kept `bg`, `surface`, `ink` and `muted` fixed; they now follow the restaurant when it has page colors.
- Filling in the test restaurant's page colors on `abar-dev` waits for the merge and the deploy (the column does not exist there before).

### Known issues

- Owners cannot set page colors until the theme picker (W2, Q51).
- Without page colors, a pale theme primary is not checked against Abar's cream page (Q51).

## App update prompts, between W1 and W2 (branch `feat/app-update-check`)

At the app thread's request, for Shajeed's ask that the app check for new versions and offer them: the copy for the prompts, and a record of the newest build for installs that over-the-air updates cannot reach.

### Shipped

- **Migration** (`supabase/migrations/20261214160000_app_releases.sql`): `app_releases`, one row per build of the diner app (variant, platform, version, build number, install link, oldest working build), which only the service role may add to and nobody may change; `get_latest_app_release(variant, platform)` for anyone. New enums `app_variant` and `app_platform`.
- **pgTAP** (`110_app_releases`): reading as anon, an anonymous session and a signed-in diner; adding as the service role and refusals for everyone else; the checks; changes and deletes refused; which build counts as the latest.
- **Shared package 0.2.3:** the `AppRelease` and `LatestAppReleaseInput` schemas with `APP_VARIANTS` and `APP_PLATFORMS`; `appUpdateStatus(runningBuild, release)`; copy for the version line in Profile and the update prompts (`app.profile.appVersion`, `app.update.*`).
- **Docs:** the data model (App releases), Q49 and Q50.

### Changed from the plan

- Not in the build plan: added for the app's test builds, which reach phones outside the stores.
- A test restaurant was added to `abar-dev` by hand at Shajeed's request (2026-12-14), so the app has a real menu to test against. It is not in this repo.

### Known issues

- New builds are recorded by hand for now (Q49).
- The update copy is English only until the French copy (Q50).

## App scan and Home support, between W1 and W2 (branch `feat/app-scan-and-home`)

Pulled forward from W4 (the `/q/<code>` lookup and diner Home) and W3 (photo storage) so the app's M3 can start: the Scan tab, "Enter restaurant code", the restaurant page and Home.

### Shipped

- **Migration** (`supabase/migrations/20261214030000_app_scan_and_home.sql`): `resolve_qr_code(code)` for anyone, which turns a table, counter or flyer code into its restaurant and table and counts the scan; `get_my_restaurants()` for the signed-in diner's Home; the public `restaurant-media` bucket for logos and menu photos (WebP, pre-sized). Scans no longer move `qr_codes.updated_at`.
- **pgTAP** (`100_app_scan_and_home`): lookups as anon, an anonymous session, guests, a member and a stranger, including the codes it must hide (unknown, inactive table, draft restaurant), scan counting, Home for each kind of caller, and the bucket.
- **Shared package 0.2.2:** `normalizeQrCode`, `formatQrCode` and `isQrCode`; `parseAbarLink` for scanned codes and incoming links (`abar.food/q`, `/r`, `/rewards` and `abar://`); `restaurantMediaUrl` with the stored sizes; the `ResolvedQrCode` and `MyRestaurant` schemas; copy for the Scan tab, "Enter restaurant code", the restaurant page, the item sheet and Home (the app thread's draft, tightened).
- **Android App Links:** `https://abar.food/.well-known/assetlinks.json` names the app's test builds before launch (`lib/app-links/android.ts`). proxy.ts already skips `.well-known/`, so the opening-soon page does not hide it.
- **Docs:** the data model (Scanning and Home), Q47 and Q48. The launch offer question moved to its own section as Q46, its intended number (Prettier had renumbered it 39).

### Changed from the plan

- Built ahead of W3 and W4 at the app thread's request. W4 still builds the `/q/<code>` page (which counts with the same function), the web restaurant page and the reward link page; W3 still builds owner uploads and the photo resizing.
- Photos are stored in fixed sizes instead of resized on request: Supabase's free plan has no image transformations.

### Known issues

- Scan counts can be raised by calling `resolve_qr_code` repeatedly (Q47).
- The demo restaurants the app tests against are not on `abar-dev` yet: that waits on Shajeed's decision (Q29, Q45).

## Why Abar on the opening-soon page, between W1 and W2 (branch `feat/why-abar`)

At Shajeed's request (2026-12-13): short copy on why Abar, for restaurants first, because they are the page's first readers, then for guests.

### Shipped

- **For restaurants** (after the opening text, before the lead form): "Turn first visits into regulars", four icon tiles: welcome gifts, a menu that answers, automatic reminders, your colours. Every point is something the build plan delivers (W4 to W9).
- **For guests** (after the form): "Rewards from places you love", three icon rows: a welcome gift, ask the menu, one app.
- Few words, big icons, at Shajeed's request: each point is a title of up to four words and a line of up to six, and a unit test holds them to it.
- `components/launch/why-abar.tsx`: server components with static Lucide icons, so the page gets no new JavaScript. The hero's "Run a restaurant?" line gave way to the restaurants section.
- **Launch offer wording** (pushed to `main` the same day as a copy change): the form intro, the message after sending and the confirmation email say that restaurants that sign up early get a special launch offer with their invitation. The offer itself is not decided yet; the invitation email must carry one.
- Shared package 0.2.1: the copy above; nothing removed or renamed.

### Known issues

- No Bengali text on the page, still at Shajeed's request.

## App sign-in support, between W1 and W2 (branch `feat/app-sign-in-support`)

Pulled forward from W4 (diner sign-in) and W8 (consent and push) so the app's M2 can start: phone sign-in with an SMS code, anonymous browsing before claiming, a first-name step after the code, a primer screen before the push permission, and Profile settings. The web's W4 reuses the same functions.

### Shipped

- **Migration** (`supabase/migrations/20261213040000_app_sign_in_support.sql`): `register_push_token` and `unregister_push_token`; the `consent_wordings` table, seeded with the push statement `push-2026-12`; the consent source `app_push_primer`; `update_consent`, which takes the sources `web_settings`, `app_settings` and `app_push_primer` from clients, looks up the wording by version and records its hash on the server; `ensure_guest(first_name)`, which creates the guest profile for a signed-in user with a confirmed phone number; and merge tickets (`create_merge_ticket`, `redeem_merge_ticket`) for an anonymous diner whose phone number already belongs to another account, which move their orders, push tokens and chat sessions to that account. It also revokes execute on `public.rls_auto_enable()` where that function exists (RUNBOOK, Supabase).
- **pgTAP:** allowed and denied cases for every new function and table, for `anon`, anonymous users, a signed-in guest and another guest.
- **Shared package 0.2.0:** copy for sign-in, onboarding, the push primer, notification channels, Profile and the sign-in gate; the push consent statement with its version and SHA-256, checked against the migration; `SMS_RESEND_WAIT_SECONDS`; input schemas for the new functions; regenerated database types. It is published after the merge (tag `shared-v0.2.0` on `main`, RUNBOOK, Releasing the shared package).
- **Local Supabase config:** anonymous sign-ins on with 150 per hour per IP address, a 60 second wait between SMS codes and a 600 second code lifetime. Nothing in it is applied to a hosted project.
- **Docs:** the hosted sign-in checklist for `abar-dev` (RUNBOOK, Diner sign-in on abar-dev), how push consent is recorded (COMPLIANCE), the data model, and Q39 to Q44.

### Changed from the plan

- Built ahead of W4 and W8 at the app thread's request. W4 still builds the web sign-in screens and W8 the SMS consent at claim, quiet hours and opt-out handling.
- The restaurant pre-sign-up form merged first, so this branch took it in and its migration was renamed to sort after `20261212200000_restaurant_leads.sql` (the deploy job applies migrations in order). Shared 0.2.0 includes 0.1.1. The prerelease 0.2.0-next.0 was tagged but never published (the package refused the publish job, 403).
- The phone provider stays off in the local config: turning on Twilio Verify there needs credentials that CI does not have, and test numbers never go in this public repo. Phone sign-in is tried on `abar-dev`, where Shajeed sets it up in the dashboard.

### Known issues

- Anonymous auth users left behind after a merge are not deleted yet (Q40).
- `abar-dev` still allows a new code every 5 seconds until the hosted resend wait is raised (Q44).
- The push consent wording waits for legal review (Q41), and deleting an account in the app waits on Q25 (Q43).

## Restaurant pre-sign-up form, between W1 and W2 (branch `feat/restaurant-pre-signup`)

A form on the opening-soon page where restaurants ask for an invitation. It ships switched off (`ABAR_LEAD_FORM`), and nothing is collected until the steps in RUNBOOK, "Restaurant lead form", are done. Leads go to the one hosted Supabase project (Q45), on the free plan, and Vercel stays on Hobby until paying restaurants exist (Q30, Q34), so the branch also adds free-plan safeguards (below).

### Shipped

- **Database** (`20261212200000_restaurant_leads.sql`): `restaurant_leads` with proof of consent (wording version, SHA-256 of the exact text shown, time, page), the versions of the terms of use and the privacy notice the lead accepted (`terms_version`, `privacy_version`, required, set by the server) and `lead_submission_attempts` (HMACs of IP addresses only). Clients have no access, and the service role gets only what `submit_restaurant_lead()`, `mark_restaurant_lead_notified()` and `lead_keep_alive()` need: it cannot read leads. Limits per IP (5 in 10 minutes, 20 a day) and overall (500 attempts or 200 leads a day). pgTAP: `080_restaurant_leads.test.sql`.
- **Shared package 0.1.1:** `LEAD_LOCALES` and `LEAD_LIMITS` (checked against the migration), `RestaurantLeadInput` (`/schemas`, with `acceptTerms`, which must be true), the consent wording with its hash (`invite-v3` above the send button, `news-v5` for the optional box) (`/consent`, pure-JS SHA-256 so web and app hash alike), `BUSINESS_DETAILS` (`/business`: Tekmadev Innovations Inc. and its published mailing address, contact email and privacy contact, filled in on 2026-12-12), `LEGAL_VERSIONS` (`/legal`: `terms-2026-12` and `privacy-2026-12`, with a test that ties each version to its page's text and "Last updated" date), and copy for the form, the confirmation email, the team's emails, the privacy notice and the terms of use.
- **Web:** the form (`components/leads`) with a server action that validates everything again, drops bots quietly (hidden field, fill time under 2.5 s), rate-limits by an HMAC of the IP (IPv6 by /64, read from `x-real-ip` on Vercel only) and stores the lead through PostgREST with the secret key in the `apikey` header. After the response (`after()`), the person gets one confirmation email through Resend, only for a newly stored lead (idempotency key `confirm-<lead id>`); with an optional team address, the Abar team gets a copy of the lead too. The form works without JavaScript: it posts to its own section (`#restaurants`), so the page comes back scrolled to the result, which sits at the top of the form, and both boxes are native checkboxes that can be ticked before any script loads. With JavaScript it moves focus to the first field to fix or to the message. The form's code loads no copy catalogue, `tailwind-merge` or Radix: the page passes its strings in (`lib/leads/text.ts`), and the kit's inputs, button and banner have base versions without them (`components/ui/*-base.tsx`), which the kit components wrap; a test follows the form's imports to keep it that way.
- **Form layout:** the section shows its intro and an "I'm interested" button; the form opens below it. The button is a native `<details>`/`<summary>`, styled as the kit's large button: it opens without JavaScript, works with Enter and Space, tells screen readers whether it is expanded, and opens by itself for find-in-page. The form is open whenever the server sent a result. Opening it moves focus to the first field (never away from a field the person already chose), but only when the person opened it (`navigator.userActivation`): find-in-page and links to a piece of text open it without moving focus. When the browser restores typed values after Back or a reload, the form opens again to show them, without moving focus. The terms box says `aria-invalid="false"` until the server finds a problem, so Chromium never reads the required, unticked box as invalid. The fields are followed by a required, unticked box, "I agree to the Terms and Privacy Notice.", whose links open `/terms` and `/privacy` in a new tab (each described to screen readers as "Opens in a new tab"); the server refuses the form without it and ties the error to the box. Then the optional news box, then the invitation statement right above the send button. The separate privacy link is gone. While the switch is off, the action still checks the fields (and stores nothing), so previews and E2E show the same answers as production.
- **Form code:** still loaded while the page starts (with the switch on), behind a dynamic import so it is not loaded while the switch is off. Loading it only when the form is opened was built and measured (the page started with 7.8 KB less script), then dropped: it needs a Suspense boundary around the form, and the server then sometimes sent the form after the rest of the page, in a hidden block that only a script shows. A person without JavaScript who sent the form got a page with no form and no result (the E2E test caught it). The loader now has no Suspense boundary, so the server always waits for the form, and a unit test fails if one comes back (`lead-form-loader.tsx` explains why). The button works before the code arrives; once it does, a form opened meanwhile takes focus to its first field.
- **Confirmation email** (`lib/leads/confirmation-email.ts`, copy `leads.confirmation`): Shajeed asked on 2026-12-12 for one good-looking email to each new restaurant and none to himself. Tables and inline styles from the tokens, a column up to 600 px wide that also fits a phone when a client drops the styles (with a fixed table for Outlook on Windows), the PNG logo (`EMAIL_LOGO`, drawn from the SVG by `apps/web/scripts/export-email-logos.mjs`; `assets.test.ts` checks it), a dark version for clients that follow the system setting and for Outlook.com, the logo on a tile Gmail's apps do not darken, three style blocks so Gmail keeps the one it uses, a preview line, and a plain-text part. It repeats nothing the person typed, takes replies at the contact email (abar@tekmadev.com), names the sender and the mailing address, says how to unsubscribe and has a `List-Unsubscribe` header. A send failure is reported, never shown to the person. Resend calls live in `lib/leads/resend.ts`, shared with the team's emails. The privacy notice and the terms mention it, and the "couldn't send" message now gives the contact email.
- **Go-live approval** (Shajeed, 2026-12-12 16:50 ET, after checking that the news line in the confirmation email depends on the box): `LEGAL_VERSIONS_IN_USE` is now true, so any change to the text of `/privacy` or `/terms` needs a new version and "Last updated" date. The form goes on when Shajeed adds its Production variables in Vercel (RUNBOOK, "Turning it on, in this order", steps 3, 4 and 9). The lawyer's review and the French pages (steps 6 and 7) are still open (Q31, Q36). Before the switch, at Shajeed's request ("we should add as much as we can about the privacy"), the privacy notice got its full set of sections (COMPLIANCE): consent, what is never done, every provider by name, other sharing, Do Not Track, security and breaches, rights with an answer within 30 days, and changes. `privacy-2026-12` keeps its version, because no lead has accepted it yet; its text fingerprint changed. RUNBOOK gained the matching procedures.
- **Abar in the form** (Shajeed, 2026-12-12 22:42 ET, after go-live): the consent statements name the sender as Abar instead of the company (`invite-v3`, `news-v5`), and the foot of the opening-soon page names the company: "© {year} Tekmadev Innovations Inc. · All rights reserved." The year comes from the build (`ABAR_BUILD_YEAR` in next.config.ts), because prerendered pages may not read the clock. Leads sent before this keep `invite-v2` and `news-v4`. Q31 asks the lawyer whether "Abar" identifies the sender well enough, and about registering it as a business name.
- **Where each lead came from** (Shajeed, 2026-12-12: keep a good amount of background data, with no new fields for the restaurant): nullable `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `referrer_host`, `device_class` and `browser_language` on `restaurant_leads`, with checks, added to `submit_restaurant_lead` as optional arguments (the migration is not merged yet, so it was changed in place). `lib/leads/attribution.ts` reads them on the server: campaign tags from the page address in the POST's `Referer` (only from Abar's own pages), the device from the User-Agent, the language from Accept-Language, and the referring site from a value the form's script adds (`document.referrer`, host name only, only when it is another site). Anything that does not fit is dropped, never an error. The optional team email lists them, the privacy notice says what is kept and why, and RUNBOOK has a count-by-source query and how to tag links.
- **Sign-up funnel in PostHog:** `lead_form_opened`, `lead_form_started`, `lead_form_submitted` and `lead_form_result` (outcome, and for `invalid` the names of the fields to fix), with no personal data (ANALYTICS). The privacy notice's visits section mentions these steps.
- **Emails to the team are optional** (Shajeed, 2026-12-12: none for now): `RESEND_API_KEY` and `ABAR_EMAIL_FROM` go together (the build refuses one without the other), and `ABAR_LEAD_NOTIFY_EMAIL` needs both. Without it, no new-lead or "not saved" emails, so the weekly CSV export is the only copy outside the table (RUNBOOK).
- **Free-plan safeguards:** a daily Vercel cron job (`apps/web/vercel.json`, once a day as Hobby allows) calls `/api/cron/keep-alive`, which needs `Authorization: Bearer <CRON_SECRET>` (compared in constant time), answers 404 while the form is off, and otherwise runs `lead_keep_alive()` through PostgREST (200; 503 and a Sentry report when the database cannot be reached). The prelaunch routing lets the path through (the proxy never sees `/api/`, and the path is also an open path). When the database cannot be reached (no answer, a timeout, an HTTP 5xx such as 540) and a team address is set, the action emails the whole lead to `ABAR_LEAD_NOTIFY_EMAIL` before answering, and shows the thank-you only if that email went out. The database's limits cannot run then, so that email has its own (`lib/leads/backup-limit.ts`: 5 per IP in 10 minutes, 20 an hour and 50 a day per server instance; past them, the rate-limit message and no email). The new-lead email now carries every detail the person gave and the consent proof (the backup copy), and the privacy notice says a copy may be emailed to the Abar team. `CRON_SECRET` is in the server env schema (32+ header-safe characters) and the build requires it with the form on.
- **Result states:** idle; success (the same reply for a new lead, a repeat email address, a suspected bot, and a lead kept by email while the database is unavailable); invalid (field errors, typed values kept); rate limited; error (store refused, or unreachable with no email sent; values kept); and, in the browser only, offline and network error.
- **Privacy notice** at `/privacy`, open before launch. It says the form uses the IP address against spam and keeps only a scrambled code made from it, usually deleted after two days and always within a month (the monthly admin pass in RUNBOOK backs the second promise), and links to the terms.
- **Terms of use** at `/terms`, open before launch: written as Tekmadev Innovations Inc.; what sending the form means (a request for an invitation, not an account or a purchase, committing neither side, no fee, no obligation, plans may change), the emails a request leads to (the invitation when Abar opens for restaurants, not when the form is sent), accurate details and authority for the restaurant, fair use, ownership of the content, no warranties and limited liability, changes, Ontario law, and contact details. Same layout as the privacy notice, which it links to.
- **Publishing rule for both legal pages** (`lib/legal/page-view.ts`, one function for both): the public site (a production build without dev pages) publishes them only while every business detail is present and the lead form or `ABAR_LEGAL_PAGES` is switched on, and otherwise says they are being finalised, so merging this branch changes nothing on abar.food. `ABAR_LEGAL_PAGES` goes on with the form at go-live and stays, so turning the form off later never unpublishes the notice and the terms that leads accepted; the build refuses it while a detail is missing. Wherever the pages are published, the opening-soon page links to both at its foot (plain links, no script). Previews and development always show them, with `[missing: ...]` for a missing detail. Unit tests cover every combination.
- **Versioned text:** a legal version now covers its page's text with the business details filled in (`LEGAL_TEXT_SHA256` in shared `legal.ts`), so a new address or privacy contact needs a new version. The database accepts only versions in the `<page>-<year>-<month>` form, so swapped or made-up values are refused. `scripts/check-versioned-text.mjs` runs in CI: it refuses new consent wording under a version already merged, and the same for legal text once `LEGAL_VERSIONS_IN_USE` is set at go-live. The news box is now `news-v5` (see "Abar in the form" below). `rpcArguments()` is typed with the generated `submit_restaurant_lead` arguments, so a changed signature fails the typecheck. `pnpm lint:styles` now refuses Tailwind radius classes that are not tokens (they make no CSS here).
- **Build guard:** with the switch on, the build stops and lists what is missing: the Supabase URL (only `https://<project ref>.supabase.co` with nothing after it, because the secret key goes there), the secret key, the IP secret, the cron secret, the Resend key and sender together or not at all (and both if the team address is set), and each business detail.
- **Gallery:** "Restaurant lead form" with every state, closed and open. `/dev/opening-soon` (dev pages only) is the opening-soon page with the form on and fictional business details, so E2E, axe and Lighthouse CI check the page as it will be; the CI Lighthouse build turns dev pages on for it. E2E specs cover the states, opening the form with the keyboard (with and without JavaScript), the links in the terms box, the terms box required by the server with and without JavaScript (and, in Chromium's accessibility tree, not invalid before the form is sent), the form sent without JavaScript, the legal links at the foot with the form closed, the opening-soon page without the form, `/privacy` and `/terms` in full (axe on the page as it starts, the open form and its errors, and both legal pages once their full text is there).

### Measured

- Shared package: 492 tests, statements 99.8%, branches 97.4%. Web app: 308 tests, statements 98.3%, branches 96.7%. pgTAP: all 9 files pass on the local stand-in (Q28), 63 checks in the new file. With the free-plan safeguards: shared package 506 tests (statements 99.8%, branches 97.4%), web app 397 tests (statements 98.5%, branches 96.9%), pgTAP still 9 files with 70 checks in `080_restaurant_leads`. With the business details, the terms of use and the publishing rule for both legal pages: shared package 544 tests (statements 99.8%, branches 97.4%), web app 418 tests (statements 98.5%, branches 96.9%). E2E: 156 tests pass in the 4 browsers and sizes against a local production build.
- Lighthouse script transfer size (the figure CI checks against 170 KB), `pnpm lhci` on local production builds: `/` and `/r/bella-casa` 152.7 KB; `/opening-soon` 154.1 KB with the form off and 161.4 KB with it on (`ABAR_LEAD_FORM=1` with fictional business details and placeholder keys, in a scratch copy); `/dev/opening-soon` 161.4 KB. The form's own code is a 7.3 KB chunk plus a 1.4 KB loader. Before the form's code dropped Radix, `tailwind-merge` and its copy of the catalogue, a review measured `/opening-soon` with the form on at 184.4 KB, over the budget. Performance and accessibility 100 on every page.
- With the "I'm interested" button, the terms box and the new wording (measured the same way, in bytes): `/opening-soon` 159,208 with the form off and 167,321 (163.4 KB) with it on; `/dev/opening-soon` 167,297, against a budget of 174,080 (170 KB). Before these changes: 159,150 off and 166,664 on `/dev/opening-soon`. The form's chunk is now 8,089 bytes. Loading it only when the form is opened measured 159,282 on `/dev/opening-soon`, but was dropped (Form code, above). Performance and accessibility 100. Shared package 553 tests (statements 99.8%, branches 97.4%), web app 452 tests (statements 98.5%, branches 96.8%), pgTAP 9 files with 81 checks in `080_restaurant_leads`, E2E 188 tests in the 4 browsers and sizes. A build with the old loader, posted to without JavaScript, sent the form in a hidden block at the end of the page; the new one sends it in place on every post, the first after a server start included.
- With the confirmation email, where each lead came from and the funnel events (2026-12-12): `/dev/opening-soon` 168,197 bytes of script (164.3 KB, 5.7 KB under the budget; 900 bytes more than before), `/opening-soon` with the form off 159,734. Performance and accessibility 100 on every page. Shared package 582 tests, web app 546, script tests 27, pgTAP 9 files with 102 checks in `080_restaurant_leads` (with and without the seed), E2E 194 passed in the 4 browsers and sizes (2 skipped: a Chromium-only check in the other browsers).
- A local production build with the form on and an unreachable store, posted to with `curl` and no JavaScript: invalid input comes back with messages and the typed values, a store failure with the error message and the values, and a filled hidden field with the thank-you and nothing sent.

### Changed from the plan

- Not in the build plan; agreed as a step before W2 (see `docs/BUILD_PLAN.md`).
- Server code reports errors with `reportServerError()` (Sentry's server SDK, flushed before the function ends) instead of the browser's `reportError()`.
- Analytics: the form sends four funnel events with no personal data (ANALYTICS). Where each lead came from is stored with the lead in the database, not in PostHog.
- One Supabase project (Q45, Shajeed, 2026-12-12): there is no separate production project, so the leads live in the hosted project that development uses (`abar-dev` in the docs). The build no longer refuses that project's URL; it checks that the URL is an https project URL instead. The lead migration reaches the project through the existing deploy job (Shajeed approves the run), so no production migration workflow is needed (Q35). Written rules for the project (never seeded, reset, linked or tested against; build sessions read lead counts only) are in RUNBOOK and `CLAUDE.md`, and `scripts/db-deploy-workflow.test.mjs` fails if the deploy job ever does more than `supabase db push` or loses its approval gate.

### Known issues

- With the form on, `/dev/opening-soon` is 5.7 KB under the 170 KB script budget (164.3 KB, Measured). RUNBOOK step 8 runs `pnpm lhci` on the real build before the switch goes on; CI checks `/dev/opening-soon` on every pull request.
- The form's code must not import the copy catalogue: Turbopack would put a second copy in its chunk (about 4.5 KB gzipped). `lead-form-bundle.test.ts` fails if it does.
- Without JavaScript there is no offline message and no fill-time check.
- The IP codes in `lead_submission_attempts` are deleted only when someone sends the form, or by the monthly admin pass (Q32); a scheduled job would make it automatic.
- No automatic deletion after 24 months yet (Q32), no unsubscribe link until the invitation emails (Q33; the confirmation says to reply or write instead), English only until the French step (Q36), which must include French versions of `/privacy`, `/terms` and the confirmation email.
- The confirmation email was checked in WebKit (Apple Mail's engine) and Chromium, light and dark, at phone and desktop widths, and with its styles stripped; not in real Gmail or Outlook. RUNBOOK step 9 checks one real email at go-live. Outlook for Windows in dark mode may show the dark wordmark on a dark page.
- Without a team address, a lead sent while the database is unreachable is not kept: the person sees the error and the contact email (Q30).
- Where a lead came from is read when the form is sent. Someone who leaves the page and comes back by a link without the campaign tags, or who opens the page again from Abar's own site, is stored without them. Without JavaScript the referring site is not sent (the campaign tags, device and language still are). Sending the form with JavaScript off sends no funnel events.
- The privacy notice and the terms of use wait for a lawyer's review (Q31). Turning the form off after go-live also takes both pages off abar.food again (Q31 lists the safe option).
- Supabase does not promise that the keep-alive prevents pausing, and Vercel does not retry a failed cron run; a paused project is resumed by hand (RUNBOOK). Vercel calls Cron Jobs legacy (to be migrated to Schedules, Q30).
- If a team address is set, the email copies of leads live in that mailbox; withdrawal, deletion and retention are by hand there too (RUNBOOK).
- The "not saved" email's limits live in each server instance's memory, so a new instance starts from zero. While the database is unreachable, the WAF rule and Resend's sending quota are the other bounds (Q37).
- E2E and Lighthouse ran locally (above), not against a Vercel preview.

## W1. Database, security and shared package (branch `phase/W1-database`)

### Shipped

- **Migrations** (`supabase/migrations/20261212040000` to `040600`): all 38 tables of plan section 7 plus the `current_consents` view, 30 enums, indexes for every foreign key and hot query, and triggers for `updated_at`, the points balance, the daily order number, order status rules and history, the live-menu guard, tag confirmation, one default variant per item, at least one owner per restaurant, the offer audit log and append-only tables.
- **Security:** RLS on every table with default deny and explicit column grants; `private.is_member()` and `private.has_feature()`; secrets (PIN, device and printer hashes) never granted to clients; staff and devices have no table access; composite foreign keys keep rows inside their restaurant.
- **Public functions:** `get_restaurant_profile(slug)` and `get_published_menu(slug)`, the only things `anon` can call. Confirmed tags only, with `allergens_unconfirmed` per item so diners see "Ask staff".
- **pgTAP:** 8 files and 371 checks: privileges, a visibility matrix over 36 tables for owners, a manager, another restaurant's owner, a guest and a stranger, and allowed and denied writes for every area.
- **Seed:** five fictional demo restaurants in the canvas themes. Bella Casa has a full menu (26 items, 8 sections, variants, 6 modifier groups including a free topping, confirmed and unconfirmed tags, a weekday lunch window), plus tables, QR codes, offers, automations, an owner, a manager, staff, three guests with rewards, points and consent history, and two orders.
- **Shared package 0.1.0:** generated database types (`/db`), Zod schemas for every JSON column and payload (`/schemas`), and business rules with tests (`/rules`: cart pricing, modifier validation, reward validity, reward codes, order status, opening hours), constants, and copy for tags, badges, cart issues and redemption results. `pnpm db:types` regenerates the types; CI checks them.
- **Docs:** `docs/DATA_MODEL.md` with the security model, an ER diagram and a generated reference of every table, column, index, trigger and policy.

### Measured

- Shared package: 397 tests, statements 99.8%, branches 97.3%. Web app: 146 tests, unchanged.
- pgTAP: 371 checks pass on a local Postgres 17 with a Supabase stand-in (Q28); CI runs them on the real stack.

### Changed from the plan

- Added `restaurants.hours` (Q22). Paused restaurants stay visible (Q23). Daily numbers restart at 1 (Q24).
- The job that applies migrations to `abar-dev` (`.github/workflows/db-deploy-dev.yml`) and the "Migration rules" CI check landed just after W1 merged. The job applies migrations only, not the seed (Q10, Q29).
- Creating restaurants, publishing menus, placing orders, redeeming, claiming and consent changes are server functions in their own phases; W1 only makes sure clients cannot do them directly (DATA_MODEL, Deferred).

### Known issues

- Deleting a guest or a restaurant is blocked by the append-only tables until the privacy admin functions exist (Q25).
- Resolved 2026-12-12: the `abar-dev` GitHub environment and its secret were set up, and the first deploy run (approved by Shajeed) applied the W1 migrations to `abar-dev`. Checked afterwards: 37 tables in `public`, all with RLS on, 91 policies, `anon` may read only `tags`, no seed. The Supabase advisor still flags `public.rls_auto_enable()` (made by the dashboard's automatic RLS setting) as callable by `anon` and signed-in users; the next database step revokes that.

## W0. Foundations (branch `phase/W0-foundations`)

### Shipped

- **Monorepo:** pnpm 12 workspaces and Turborepo. `apps/web` (Next.js 16.5, React 19.3, TypeScript strict), `packages/shared`, `packages/config` (ESLint 10 flat config, TypeScript and Prettier presets). Commitlint and Husky hooks (lint-staged on commit, Conventional Commits on the message).
- **Shared package `@tekmadev/abar-shared` 0.0.2:** tokens (colors, type, spacing, radius, motion) emitted as TypeScript, CSS variables and JSON; the theme engine and 5 demo themes plus the Abar theme; the English copy module with `t()` and `tPlural()`; the NANP phone helpers; `hasFeature`. ESM with subpath exports, no DOM or React Native imports. 232 tests, 100% coverage.
- **Web app:** env validated at build time; host routing in `proxy.ts` for the diner, dashboard and orders areas (path prefixes in development and previews, one-hop 308 redirects between hosts); Tailwind 4 theme from the tokens; Nunito and Inter through `next/font`; placeholder pages for all three areas; not-found and error pages; a health route; app icons drawn from tokens; security headers.
- **Opening-soon page:** abar.food shows a single on-brand page (a steaming cloche, what Abar is, and a line for restaurants) until launch; previews keep the full app. `ABAR_PRELAUNCH=0` in Vercel production is the launch switch.
- **Base UI kit** with every state: buttons and icon buttons, text, search, phone and one-time-code inputs with labels, hints and errors, checkbox, toggle, chips, tags, cards, sheet, modal, toast with undo, banners, status icons, skeletons, spinner, progress, stepper and empty state. A dev-only gallery at `/dev/components` shows every component in the Abar theme and the 5 demo themes.
- **Observability:** Sentry (server, edge and client; the client SDK loads only when a DSN is set) and PostHog (loads after the page is idle, no autocapture or session replay, Do Not Track respected). One event so far, documented in `docs/ANALYTICS.md`.
- **Supabase:** CLI config, the first (empty) migration, a seed file, a baseline pgTAP test (Postgres 17, RLS on every public table, anon cannot create objects), and a `health` Edge Function with Deno tests.
- **CI (GitHub Actions):** gitleaks on every PR and weekly on the full history, commitlint, typecheck, lint (ESLint, publint, token-only style check, Prettier), unit tests with coverage thresholds, pgTAP against a local database, Edge Function format, lint, typecheck and tests, Playwright with axe in 4 browsers and sizes, and Lighthouse CI on diner pages. A tag workflow publishes the shared package to GitHub Packages.
- **Docs:** `CLAUDE.md`, this file, open questions, architecture, runbook, analytics, and skeletons for the data model, AI and compliance docs. `.env.example`.

### Measured

- Unit tests: 146 in the web app (statements 96.9%, branches 96.6%), 232 in the shared package (100%).
- End-to-end: 120 tests across iPhone 13 (WebKit), Galaxy S8 (Chromium), 1024 px Safari and 1280 px Chrome; axe clean on every page, every gallery theme and the open sheet and modal.
- Lighthouse (mobile, simulated throttling) on `/r/bella-casa`, `/` and `/opening-soon`: performance 100, accessibility 100, best practices 100, LCP about 0.76 s, CLS 0.
- JavaScript on diner pages and the opening-soon page: 149.5 KB gzipped (Lighthouse script transfer size, the number CI checks) against the 170 KB budget.

### Changed from the plan

- E2E and Lighthouse run against a local production build in CI, not against the Vercel preview (Q11).
- Supabase: no Docker on the build machine, so database tests run in CI only; the existing "Abar" project (ca-central-1) is used as `abar-dev` (Q10).
- The full build plan stays in the project files; `docs/BUILD_PLAN.md` is an index (Q9).
- `@tekmadev/abar-shared@0.0.1` was published from the W0 branch (tag `shared-v0.0.1`) once CI was green, before the merge, so the app could start. Later versions are tagged on `main`.
- The Vercel project could not be created from the build session (no permission); Shajeed created it and set the root directory and domains (Q20, Q21).
- Added at Shajeed's request: the opening-soon page for abar.food. Added at the app thread's request: shared copy for the app's design system and the shared phone helpers (shared 0.0.2, tagged on `main` after the merge).
- After W0, at Shajeed's request: the approved Abar logo (the Table sun) replaced the placeholder brand tile, the app icons drawn from tokens and the cloche on the opening-soon page. The web now has the logo, the favicon, Apple and home screen icons, a web app manifest, the social card image, a `BrandLoader`, and the loader as the opening-soon art.

### Known issues

- A restaurant link with an impossible slug (for example `/r/Bad_Slug`) shows the not-found page with `noindex` but answers HTTP 200, because the page streams (Q15).
- Resolved 2026-12-12: the Supabase CLI on the build machine is signed in; linking is not needed (Q10).
