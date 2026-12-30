# Changelog: @tekmadev/abar-shared

Every release lists what the React Native app (`Tekmadev/abar`) must update.
Versions follow semver; before 1.0, a breaking change bumps the minor version.

## 0.2.53 (deleting an account)

A guest can delete their account for good. Apple asks that it can be started inside the app (App Review Guidelines, 5.1.1(v)); Google Play also asks for a page on the web, which is `https://abar.food/delete-account`.

- `/copy/account-deletion`: the words, the same in the app and on the website, with `tAccountDeletion()` and `tAccountDeletionPlural()`. The label of the button on the account screen stays `account.profile.deleteAccount` in `appEn`.
- `AccountDeletion`, `AccountDeletionBlock`, `ACCOUNT_DELETION_BLOCKS`, `DeleteAccountResult`, `ACCOUNT_DELETION_MINUTES` (`/schemas`), and `DELETE_ACCOUNT_PATH` (`/constants`).
- Database types: `get_account_deletion` and `delete_my_account`, both called with the guest's own session.

**App action:** needed before the app goes to the stores. On the account screen, "Delete account" calls `get_account_deletion()`. With `blocked`, show `blocked.<reason>`; else show `confirm` with what would be lost, and `goes` and `stays`. Then `delete_my_account()`. It answers `sign_in_again` when the last sign-in is more than ten minutes old: text a code to the account's number (or sign in with Google again) and call it once more. After `ok`, forget the session and everything stored on the phone, and show `done`. Do not call Supabase's sign-out first or after: the session is already gone. Nothing here works before migration `20270116090000` is on the database.

## 0.2.52 (win-back gifts, and offers by notification)

An owner can set a gift for guests who stopped coming, with the number of days without a visit (30 at first). A guest's phone hears of it: "We miss you at Bella Casa". That is a restaurant's offer, so it goes only to guests who said yes to that restaurant's offers by notification, which no statement covered until now. Apple asks for that yes to be given in the app, with a way to take it back there (App Review Guidelines, 4.5.4), so both statements are for the app alone.

- `offersConsent('push', restaurant)` (`/consent-wordings`): the statement `offers-push-2026-12`, for a switch per restaurant on the account screen. `get_my_account` already answers `consents.restaurants[].push`, and `update_consent` takes it like the ones for texts and emails.
- `appPromoConsentText(restaurant)` and `APP_PROMO_CONSENT_VERSIONS` (`/consent-wordings`): the app's own offers box, for notifications, texts and emails in one. `claim_order_perks` takes the three versions with `p_source` `app_claim`, and refuses the one for notifications from the website, whose box stays as it was.
- `account.promos.push` ("Notification offers") and `appConsent` (the two statements) in `appEn`, and `account.promos.title` is now "Offers from restaurants".
- The gift is a reward like any other in `get_my_rewards`, with `rules.kind` `winback`. Its notification carries `RewardPushData` with `reminder` `ready`, on the channel `offers`, which every app version has.
- `REWARD_NEWS`, `RewardNews` (`/push`): with `winback`, for `rewardReminderText()`.
- For the dashboard: `winback_gift` in `RestaurantAutomations`, `WinbackGift`, `WinbackGiftInput` (`/schemas`), `WINBACK_DAYS` (`/opening`) and the staff words `rewardsPage.winback`.
- Database types: `give_winback_gifts` for the server alone; `save_winback_gift` for a restaurant's owner.

**App action:** until the app asks, nobody gets a win-back gift. Two changes, both over the air. On the account screen, a third switch per restaurant, "Notification offers", that shows `offersConsent('push', name)` before it turns on and records its version (the other two should show `offersConsent` as well, not the box's text). In the claim, show `appPromoConsentText` next to the box and send `APP_PROMO_CONSENT_VERSIONS`. The database takes both once migration `20270115090000` is on it.

## 0.2.51 (a halal restaurant)

A restaurant can say that its whole menu is halal, with who certified its food if it tells. (There is no 0.2.49 or 0.2.50.)

- `RestaurantProfile.whole_menu_halal` (`/schemas`): whether it says so. False from a database without the column and in a profile saved before.
- `RestaurantProfile.halal_certified_by`: who certified the food, on one line and at most 80 characters, or null when the restaurant did not tell. Always null while `whole_menu_halal` is false.
- Words (`/copy`): `app.restaurant.halal` ("100% Halal"), and beside it always whose word that is: `app.restaurant.halalCertifiedBy` ("Certified by {certifier}"), or `app.restaurant.halalStated` ("Stated by the restaurant") when `halal_certified_by` is null. No check mark and no icon that looks as if Abar had checked it.
- The menu chat (`/chat`): `ChatAnswer.wholeMenuHalal` and `ChatAnswer.halalCertifiedBy`, read from the answer's `whole_menu_halal` and `halal_certified_by`. `chatAnswerText()` puts them into words ("The restaurant says its whole menu is halal."), so an app that uses it needs nothing else.
- For the dashboard alone: `halal` in `SettingsPage`, `MAX_HALAL_CERTIFIER_LENGTH` (`/constants`), the words `settingsPage.halal`, and `save_halal` in the database types.

**App action:** upgrade, and show the badge with its line in the restaurant's header when `whole_menu_halal` is true. A test that builds a `ChatAnswer` by hand needs `wholeMenuHalal` and `halalCertifiedBy`. Works over the air.

## 0.2.48 (orders at any time on a test restaurant)

A switch in the dashboard's settings, only for restaurants the Abar team marked as test ones: orders go through whatever the time is. Off at first.

- Nothing changes in what the app reads. While the switch is on, `get_restaurant_profile` answers with no `hours` (`[]`, as for a restaurant that has not entered any), `get_published_menu` with no `availability` on its sections, and `place_order` and the group functions never answer `restaurant_closed` or `not_available_now`.
- For the dashboard alone: `order_any_time` in `SettingsPage`, the words `settingsPage.testing`, and `set_order_any_time` in the database types.

**App action:** none.

## 0.2.47 (birthday gifts)

An owner can set a gift for guests' birthdays. The database gives it a week before the birthday to guests who have been at the restaurant and told Abar their birthday, once a year, and their phone hears of it.

- The gift is a reward like any other in `get_my_rewards`: `rules.kind` is `birthday`, it can be used at once, and its days count from the birthday.
- `REWARD_NEWS`, `RewardNews` (`/push`): the reminders and `birthday`, for `rewardReminderText()`. The notification carries `RewardPushData` with `reminder` `ready`, so the app needs nothing new to open it.
- `RestaurantAutomations` (`/schemas`) and the staff words of the dashboard's Rewards page (`rewardsPage.birthday`, `rewardsPage.reminders`).
- Database types: `give_birthday_gifts` for the server alone; `get_automations`, `save_birthday_gift` and `set_reminders` for a restaurant's owner.
- For the dashboard alone: `REGIONS_WITHOUT_ORDERS` (`/constants`) and `can_take_orders`. Abar takes no orders in Quebec yet, so a restaurant there is `loyalty_only`, which the app already knows.

**App action:** none.

## 0.2.46 (reminders of rewards)

Once a day the website reminds guests with the app of the rewards they have: a gift for the next visit can be used from today, or a reward is about to end. Only guests who agreed to notifications (`push-2026-12`), never at night, each reminder once.

- `RewardPushData` (`/schemas`): what such a notification carries: `type` `reward`, `reward_id` and `reminder` (`ready` or `expiring`). They use the `rewards` channel every app version has, so an app from before this shows them as they are.
- `REWARD_REMINDERS`, `RewardReminderKind` and `rewardReminderText()` (`/push`): the kinds and the words. The server uses them; the app needs neither.
- Database types: `begin_reward_reminders` and `finish_reward_reminders`, for the server alone.
- For the dashboard alone: `FIRST_REWARD_POINTS`, what a first reward is suggested at (500 points for a café, 1,000 for a sit-down place), and the database functions of the team's own panel.

**App action:** when a notification is opened, try `RewardPushData` where `OrderPushData` does not fit, and open that reward (`reward_id`, from `get_my_rewards`), or the list of rewards when it is gone by then. Works over the air.

## 0.2.45 (a check against robots)

A check that a person is asking, before a sign-in code is texted (Cloudflare Turnstile). It is off until Shajeed sets its keys, and Supabase's own part goes on last, once the app sends tokens.

- `ROBOT_CHECK_PATH` (`/constants`): `/robot-check` on the website runs the check for the app. It answers 404 while the check is off.
- `RobotCheckMessage` (`/schemas`): what that page tells the app: `token` (with the token), `press` (the person has to press a box, so show the page) or `failed`.
- Copy: `signIn.robotCheck`, `signInError.robot_check`.

**App action:** needs a new build, because a web view is a native module (`react-native-webview`). Before Supabase's check goes on:

1. Before each `signInWithOtp` and each `signInAnonymously`, load `https://abar.food/robot-check` in a web view (JavaScript and DOM storage on; `about:blank` and `about:srcdoc` allowed) and read its messages with `RobotCheckMessage`. Keep it out of sight until `press`, then show it, with a way to close it. Accept messages and navigation only from `https://abar.food` and `https://challenges.cloudflare.com`.
2. Pass the token as `options.captchaToken`. A token counts once and lasts five minutes: get a new one for each request, also for another code.
3. On a 404 the check is off: ask without a token. When the page does not load or says `failed`, ask without a token too and let Supabase decide; its `captcha_failed` error reads `signInError.robot_check`.
4. `updateUser({ phone })`, `verifyOtp` and refreshing a session need no token.

## 0.2.44 (the gift comes with a first order)

Shajeed, 2026-12-22: the welcome gift comes right after a guest's first order, on the website or in the app, and is for their next visit. It goes to a guest who has signed up with a first name, a phone and an email. The order's page also offers the points of an order placed without an account, never twice with the bill staff type.

- Database: `claim_welcome` is gone. The server gives the gift when the kitchen accepts the order: one per phone number per restaurant, and in a group round one to everybody who had something of it. A first bill that staff type after scanning the guest's code counts as a first order, so a restaurant that takes no orders through Abar can give a gift too. An order cancelled after that, or a bill taken back, takes an unused gift back (`void`), and another one of the guest's there gives it instead. For a guest without an email it waits, and comes the moment they have one (`complete_sign_up` or `save_my_email`).
- `get_my_order_perks(p_order_id)` answers `OrderPerks` or null: `needs` (`sign_up`, `email`, `claim` or null), `gift` (`OrderGift`: `offered`, `coming`, `given` with its `reward_id`) and `points` (`OrderPoints`: `offered`, `coming`, `given`, `billed`). It works for the session that placed the order, signed in or not, and for everybody in a group round.
- `claim_order_perks(p_order_id, p_source, p_promo_wording_versions?, p_qr_code?)` answers `ClaimOrderPerksResult`: it makes an order placed without an account the guest's, and gives what it earns. `ClaimOrderPerksInput`, `CLAIM_ORDER_PERKS_ERRORS`, `ORDER_CLAIM_HOURS` (how long an order can be claimed).
- `save_my_email(p_email)` adds an email to a signed-up account, unconfirmed; `SaveMyEmailInput`. `complete_sign_up` also takes no email (null, or `''` where the generated types want text) and then keeps the one it has: `SignUpDetailsInput.email` may be null. Being signed up means the terms are accepted, so `claim_points_reward` no longer answers `sign_up_needed`, nor the group functions `sign_up_first`, because an email is missing.
- Rewards: `starts_at` in `get_my_rewards`, `MyReward`, `RewardState` and `StaffReward`, null for at once. `checkRedeemable()` answers `not_valid_now` before it, as the database does; `startsLater(reward, now)`.
- Copy: a new entry point, `@tekmadev/abar-shared/copy/order-perks` (`orderPerksEn`, `tOrderPerks()`, `tOrderPerksPlural()`), with the words for the menu, the order's page and the sign-up behind it. `reward.startsOn`. Gone from `en.welcome`: `badge`, `offerTitle`, `claim`, `validFor`, `menuBar`, `signUpTitle`, `signUpBody`, `getReward`, `gettingReward`, `phoneBody`, `numberHasAccount` and `results` (the app uses none of them); gone from `en.reward`: `alreadyTitle`.
- Removed: `ClaimWelcomeInput`, `WelcomeClaimInput`, `ClaimWelcomeResult` and `CLAIM_WELCOME_RESULTS`. Nothing used them but the website.

**App action:** once migrations `20270104090000` to `20270106090000` are on the database:

1. On an order's screen, call `get_my_order_perks` and show what it says, with the words of `copy/order-perks`. While `needs` is `sign_up` or `email`, send the guest to finish that; after signing up, call `claim_order_perks` with `app_claim` (an order the guest placed signed in needs no claim, and answers the same).
2. Ask for the email when a guest gets a gift, not before: the details step may leave it out (`email: null`, and `p_email: ''`), and a guest without one adds it with `save_my_email`. Treat a guest as signed up when they have accepted the terms, not when they have an email: guests from the website or an older account may have none.
3. Show `starts_at` on a reward that is not usable yet (`startsLater()`, `reward.startsOn`), also offline.
4. A gift that came with a bill has no order to show it on: it appears in `get_my_rewards`.
5. A reward can now become `void`: show it as cancelled, or leave it out.

## 0.2.43 (the website's second design pass)

- Theme: `hoverFill(fill, text)`, the color of a filled button under a pointer, always at least as readable as the button itself. `tokens.css`, `themeToCssVariables` and `pageToCssVariables` carry it as `--abar-primary-hover`, `--abar-success-hover`, `--abar-danger-hover` and `--abar-ink-hover`. A phone has no pointer, so the app needs none of it.
- Copy: `welcome.menuBar` takes `{gift}` (what the guest gets) in place of `{offer}`; `reward.ended.*`, the heading of a gift that was used, expired or was cancelled; `errors.toStart`.

**App action:** none needed. The website now names a gift by what the guest gets (`reward_description`, "A free tiramisu with your first meal.") and shows the title ("Welcome to Bella Casa") as the small line under it; a reward bought with points is still its title. The app's reward screens read best the same way.

## 0.2.42 (ordered before)

- Schemas: `OrderedBefore` and `OrderedBeforeDish`, the answer of `get_my_ordered_before(p_restaurant_id)`: the dishes the signed-in guest (an app session too) ordered on 2 visits or more at that restaurant, most visits first, then the latest, at most 10 (`ORDERED_BEFORE_CANDIDATES`). A visit is an order the kitchen took (`ORDERED_BEFORE_STATUSES`), or all of a group's rounds, where only the dishes the guest added count.
- `buildMenuModel(menu, now, query, { orderedBefore })`: with the ids of those dishes and no search, the first 3 still on the menu (`ORDERED_BEFORE_LIMIT`) come first, under `ORDERED_BEFORE_SECTION_ID`, each as its own section shows it (sold out, not served now). Row keys start with `ordered:`. Without `orderedBefore` nothing changes.
- Copy (`/copy/app`): `orderedBefore.title`, "Ordered before".
- Database types: `get_my_ordered_before`.

**App action:** on a restaurant's menu, call `get_my_ordered_before` with its id alongside the menu, parse it with `OrderedBefore`, and pass the ids to `buildMenuModel`. Title the section with `tApp('orderedBefore.title')`. If the answer is not there when the menu is, show the menu without it.

## 0.2.41 (one switch for the menu chat)

- `RestaurantProfile.menu_chat`: whether guests may ask about this restaurant's menu now. True only when the restaurant is live, its plan has the menu chat, and Abar has the chat switched on. It defaults to `false` when the database does not send it yet.
- Database types: `get_restaurant_profile` returns `menu_chat`.

**App action:** show "Ask about the menu" only while `menu_chat` is true. The `menu-chat` function refuses every question with 404 `{ "error": "unavailable" }` while it is false, so a profile read before the chat was switched off ends in that error (`chatErrorText('unavailable')`).

## 0.2.40 (text that follows the browser's size)

For the website's stylesheet; the app needs nothing from it.

- `tokens.css`: text sizes, line heights and letter spacing are in `rem`, and what holds text (touch targets, buttons, fields, chips, and the column of a guest page) grows with it and never gets smaller than the design. At the normal size every value is the same as before.
- `tokens.json` and the exported tokens did not change.

**App action:** none.

## 0.2.39 (a restaurant's settings)

For the settings page on the website; the app needs nothing from it.

- Schemas: `SettingsPage`, `SettingsResult`, `DeleteRestaurantResult`, `OrderingInput`, `PairedScreen` and `SETTINGS_ERRORS`.
- Database types: `get_restaurant_settings`, `save_ordering`, `set_restaurant_paused`, `sign_out_screen`, `delete_restaurant` and `restaurants.deleted_at`.
- Copy (`/copy/staff`): `settingsPage.*`, `dashboard.nav.settings`, `homePage.next.paused` and `access.start.settings`.

**App action:** none. A restaurant can now really be `paused`, which the app already shows, and one that was deleted is gone from every answer.

## 0.2.38 (the dashboard's numbers)

For the dashboard's home page on the website; the app needs nothing from it.

- Schemas: `RestaurantNumbers`, `PeriodNumbers` and `NUMBERS_DAYS`.
- Database types: `get_restaurant_numbers`.
- Copy (`/copy/staff`): `homePage.*`, `dashboard.nav.home` and `access.start.home`.

**App action:** none.

## 0.2.37 (opening a restaurant)

For opening a restaurant on the website; the app needs nothing from it.

- New entry `/opening`: `OPENING_NEEDS`, `MAX_TABLES`, `MAX_GIFT_LENGTH`, `MAX_GIFT_MIN_SPEND_CENTS` and `DEFAULT_GIFT_EXPIRY_DAYS`, apart from `/constants` so that guest pages do not load them.
- Schemas: `RestaurantOpening`, `OpeningResult`, `OPENING_ERRORS`, `RestaurantTable`, `WelcomeGift`, `WelcomeGiftInput`, `TableLabel` and `TableLabels`.
- Database types: `get_opening`, `add_tables`, `rename_table`, `remove_table`, `add_counter_code`, `save_welcome_gift`, `open_restaurant` and `restaurants.opened_at`.
- Copy (`/copy/staff`): `codesPage.*`, `setup.gift.*`, `setup.open.*`, `setup.live.*` and `dashboard.nav.codes`.

**App action:** none.

## 0.2.36 (the menu import's words)

For importing a menu on the website; the app needs nothing from it.

- Copy (`/copy/staff`): `menuImport.*`, `menuPage.imports.*`, `menuPage.editor.review.*`, and two lines of `menuPage.empty`.
- New entry `/menu-limits`, so that guest pages do not load them: the menu limits of 0.2.32, the import limits and `REVIEW_REASONS` of 0.2.35 (all were in `/constants`), `MENU_IMPORT_FILE_TYPES`, `MenuImportFileType` and `MENU_IMPORT_MEDIA_TYPES` (were in `/schemas`), and the new `MAX_IMPORT_PAGES`. Nothing but the website used them.

**App action:** none.

## 0.2.35 (importing a menu)

For importing a menu from files on the website; the app needs nothing from it.

- Database (reaches `abar-dev` when the migration deploy is approved): an owner's PDF, photos or spreadsheet become a draft menu to check and publish.
- Schemas (`/schemas`): `MenuImportFile`, `MenuImportFiles`, `StartMenuImportResult`, `RetryMenuImportResult`, `MenuImportProgress`, `ImportedDish`, `ImportedChoice`, `ImportedMenu`, the lists of file types and errors, and `MENU_IMPORTS_BUCKET`. `DraftDish` has `review_reasons` and `DraftMenu` has `import_id`.
- **Changed:** `MenuImportResult` has a new shape. Nothing used the old one.
- Constants: `REVIEW_REASONS`, `MAX_IMPORT_FILES`, `MAX_IMPORT_FILE_BYTES`, `MAX_IMPORTED_MENUS`, `MAX_IMPORTS_PER_DAY`.

**App action:** none.

## 0.2.34 (photos of dishes)

For the menu editor on the website. Additions only. Dishes can now have a photo: `photo_path` in `get_published_menu()` was always there, and is no longer always null.

- Copy (`/copy/staff`): `menuPage.dish.photo.*`.

**App action:** none, as long as it draws `photo_path` with `restaurantMediaUrl` and a dish without one as before.

## 0.2.33 (the menu editor's words)

For the menu editor on the website; the app needs nothing from it. Additions only.

- Copy (`/copy/staff`): `menuPage.*`, `dashboard.nav.menu`, and the team page's link to the editor.

**App action:** none.

## 0.2.32 (editing and publishing a menu)

For the menu editor on the website; the app needs nothing from it. Additions only.

- Database (reaches `abar-dev` when the migration deploy is approved): an owner edits a draft of a menu and publishes it. `get_published_menu()` answers the same shape as before. **Dishes, sizes and options now keep their ids when a menu is published again**, so a cart on a phone survives it.
- Schemas (`/schemas`): `DraftMenu`, `DraftSection`, `DraftDish`, `DraftDishTag`, `DraftChoice`, `ManagedMenu`, `ManagedMenus`, `ServingWindow`; what the editor sends: `MenuName`, `MenuSectionInput`, `MenuDishInput`, `MenuChoiceInput`, `MenuOrderInput`, `ServingWindowInput`, `DishAvailability`; what it gets back: `MenuChangeResult`, `OpenMenuResult`, `PublishMenuResult`, `DishAvailabilityResult` and their error lists; `MENU_LIMITS`.
- Constants: `MAX_MENUS`, `MAX_MENU_SECTIONS`, `MAX_MENU_DISHES`, `MAX_MENU_CHOICES`, `MAX_CHOICES_PER_DISH`, `MAX_OPTIONS_PER_CHOICE`, `MAX_SIZES_PER_DISH`.

**App action:** none.

## 0.2.31 (the opening-soon page, told with pictures)

For the page abar.food shows before launch; the app needs nothing from it.

- Copy: the page's words moved from `en.launch` to `launchEn` in a new entry point, `@tekmadev/abar-shared/copy/launch`, read with `tLaunch()` (types `LaunchCopyKey`, `LaunchCopyVars`), so that pages which never show them stop downloading them. The eyebrows and the icon points are gone; `title`, `body` and `restaurants.body` are new, with `ownerAction`, `gift.*` and `pictures.*`. `leads.intro` is shorter.
- Tokens: `typography.heroLarge` (72) and `typography.hero` (44), for a page that persuades. Not for the app's screens.

**App action:** none; the app never showed `launch.*`.

## 0.2.30 (the restaurant's setup pages)

For the restaurant's setup on the website; the app needs nothing from it. Additions only.

- Schemas (`/schemas`): `RestaurantBasics`, `RestaurantSetup`, `CanadianPostalCode`.
- Constants: `CANADIAN_REGIONS`, `CANADIAN_TIME_ZONES`, `REGION_TIME_ZONES`, `MAX_PERIODS_A_DAY`, and the longest city, address, cuisine and link.
- Copy (`/copy/staff`): `setup.*`, `canada.*`, `dashboard.nav.setup`, `dashboard.signIn.newHere` and `.setUp`.

**App action:** none.

## 0.2.29 (the theme engine, and creating a restaurant)

For the restaurant's setup on the website; the app needs nothing from it. Additions only.

- Theme (`/theme`): `themeFromColor(color)` makes a restaurant's five theme colors from one brand color, always readable; `themeAlternates(color)` gives a deeper, a warmer and a black one; `logoColors(pixels)` finds a logo's brand colors; `isNeutralColor(color)`.
- Database (reaches `abar-dev` when the migration deploy is approved): `create_restaurant(p_request_id, p_name, p_timezone)`.
- Schemas (`/schemas`): `RestaurantName`, `CreateRestaurantInput`, `CreateRestaurantResult`, `CREATE_RESTAURANT_ERRORS`. Constants: `MAX_RESTAURANT_NAME_LENGTH`, `MAX_DRAFT_RESTAURANTS`.

**App action:** none.

## 0.2.28 (the page behind a group's link)

For the website; the app needs nothing from it. Additions only.

- Copy: `groupLink.*`, the page at `https://abar.food/g/<code>` for a phone that did not open the link in the app.

**App action:** none for this version. For a group's link to open in the app, its link settings need the path `/g/` (`docs/GROUP_ORDERING.md`, "Links").

## 0.2.27 (groups on the Orders screen)

For the restaurant's screens; the app needs nothing from it. Additions only.

- Database (reaches `abar-dev` when the migration deploy is approved): `get_orders_board()` has `groups`, and `set_group_member_paid` and `close_group_from_screen` for an Orders screen. Staff closing a group ends it for its guests, as the host does, and a tick shows in `Group.bill.parts[].paid_cents`.
- Schemas (`/schemas`): `BoardGroup`, `OrdersBoard.groups`, `SetGroupMemberPaidInput`, `SetGroupMemberPaidResult`, `CloseGroupResult`, and `AddBillInput.forTable`.
- Copy (`/copy/staff`): `ordersScreen.round.*`, `ordersScreen.groups.*`, `redeem.points.covers.*`.

**App action:** none.

## 0.2.26 (group orders)

Friends at one table order together from their own phones and split the bill (Shajeed, 2026-12-18). Dine-in, and in the app only. Everything the app calls, with its errors, is in `docs/GROUP_ORDERING.md`. Additions only.

- Database (reaches `abar-dev` when the migration deploy is approved): `start_group_order`, `find_table_groups`, `join_group_order`, `ask_to_join_group`, `answer_join_request`, `get_group_order`, `get_my_group_order`, `save_group_line`, `remove_group_line`, `set_group_ready`, `nudge_group`, `lock_group_order`, `unlock_group_order`, `send_group_order`, `set_group_split`, `hand_over_group`, `remove_group_member`, `leave_group_order`, `close_group_order`. For signed-in guests who finished signing up.
- Schemas (`/schemas`): `Group` and its parts (`GroupRestaurant`, `GroupMember`, `GroupLine`, `GroupRound`, `GroupBill`), `GroupResult`, `LockGroupResult`, `SendGroupResult`, `GroupOrderIssue`, `TableGroups`, `GroupBroadcast`, `GROUP_ERRORS`, `GROUP_STATUSES`, `GROUP_MEMBER_STATUSES`, `GROUP_SPLITS`, and `groupTopic(groupId)`.
- `PlacedOrder` has `group` (null for an order of one guest), and its items `member_id`, `for_everyone` and `has_note`. `get_my_order()` and `get_my_orders()` include the rounds a guest was part of. Other guests' notes come as null with `has_note` true.
- Links: `parseAbarLink()` reads `/g/<code>` as `{ kind: 'group', code }`, and `groupLink(code)` makes the host's link. `normalizeGroupCode()`.
- Constants: `MAX_GROUP_PEOPLE`, `GROUP_CODE_LENGTH`, `GROUP_IDLE_HOURS`, `GROUP_LOCK_MINUTES`, `GROUP_NUDGE_WAIT_SECONDS`, `GROUP_ASK_WAIT_SECONDS`.
- Copy (`/copy/app`): `groups.*`.
- For staff screens: `FindGuestResult.table_order_cents`, and `add_bill` takes `p_for_table`.

**What the server sends:** everyone who was in the group when a round was sent, and still is, gets its notifications. Only the host's phone gets the one that rings, and `OrderPushData` has `rings` to say so: true on the phone that rings when the order is ready, missing from an older server, which means true.

**App action:** works with older apps as it is; a group's round looks like an ordinary order there. For groups:

1. Keep one `Group` on the screen and replace it with the group of any answer, also of an error, when its `version` is not older.
2. Join the private topic `groupTopic(id)` while the group is open, or while asking. On `changed` with a newer version, and after every reconnect, call `get_group_order()`. `nudge` is for the members in `member_ids`.
3. Make the id of a line and of each request (`p_line_id`, `p_request_id`) once, and keep it for retries.
4. Send with the `cart_version` the host checked. On `changed`, lock again and show the order again.
5. Open the full screen that rings (`orderReady.*`) only when `rings` is not false, and for an order read without its notification, only when `order.group` is null or `order.group.host` is `order.group.me`.
6. A `switch` over `AbarLink` needs the new `group` case.

## 0.2.25 (order alerts: the phone as a pager)

The server now sends a notification when a restaurant accepts an order, marks it ready or cancels it (Shajeed, 2026-12-18). Additions only.

- A new entry point, `@tekmadev/abar-shared/push`: `PUSH_CHANNELS` (the Android channel ids, with the new `order-ready`), `ORDER_READY_SOUND` (`order_ready.wav`), `ORDER_READY_MIN_APP_VERSION` (`0.6.0`), `ORDER_ALERT_STATUSES`, and for the server `orderAlertText()` and `hasOrderReadyPager()`.
- Schemas (`/schemas`): `OrderPushData`, the `data` of these notifications: `{ type: 'order', order_id, status }`, with `status` `accepted`, `ready` or `cancelled`.
- Copy (`/copy/app`): `orderReady.*`: the full screen's title, body and button (`stop`), and the new channel's name and description.
- Database (reaches `abar-dev` when the migration deploy is approved): nothing for the app to call. Phones are found through `register_push_token`, so keep its app version current: the server reads it to decide whether a phone can ring.

**What the server sends:** `priority: high`, `ttl` one hour, `tag` and `collapseId` `order-<order id>`, so each step takes the place of the one before. Accepted and cancelled use the channel `orders` and the usual sound. Ready uses `order-ready` and `order_ready.wav`, with `interruptionLevel: time-sensitive`, for app versions from 0.6.0; older ones get `orders`.

**App action:** works with older apps as it is. For the pager, in one build with version 0.6.0 (a native build, because of the sound and the entitlement; if it has to be another version, tell the web thread, since the server goes by it):

1. Add `order_ready.wav`, at most 30 seconds, to the `expo-notifications` config plugin's `sounds`, for both platforms.
2. Create the Android channel `PUSH_CHANNELS.orderReady` with the highest importance, that sound, a long vibration pattern, lights, and `audioAttributes.usage` `ALARM`, so it rings on vibrate too. A channel's sound cannot be changed once it exists, so get it right before the first release.
3. Add the iOS time-sensitive notifications entitlement.
4. When a notification with `OrderPushData` is tapped, open `/orders/<order_id>`.
5. While the app is open, show the full screen (`orderReady.*`) when an order becomes ready, with the sound, vibration and flashing until "Got it" is tapped, and no notification on top. Respect Reduce Motion: no flashing faster than three times a second in any case.

## 0.2.24 (the menu chat)

Guests ask about a restaurant's menu and get dishes back (docs/AI.md). Additions, and some reworded `chat.*` lines nothing used yet.

- A new entry point, `@tekmadev/abar-shared/chat`, with what the `menu-chat` Edge Function sends: the types `ChatEvent`, `ChatAnswer`, `ChatDish`, `ChatVerdict`, `ChatOutcome` and `ChatErrorCode`; `chatEventReader()` turns the pieces of the stream into events and leaves out anything unexpected; `chatErrorCode(body)` reads an error answer; and for the screen, `chatDishGroups(answer)`, `chatClosingText(answer)`, `chatNeedLabel(code)`, `chatErrorText(code)` and `chatAnswerText(answer)`, the sentence it opens with.
- Constants: `CHAT_MAX_QUESTION_LENGTH` (500), `CHAT_MAX_MESSAGES_PER_ADDRESS`, `CHAT_MAX_MESSAGES_PER_RESTAURANT_PER_DAY`. `CHAT_MAX_MESSAGES_PER_SESSION` (20) and the 60 a day for an account are as before.
- Copy (`/copy`): `chat.*`, every word of the chat: the verdicts, the closing lines, the errors, and `chat.forServer.*` for the screen to show to a server.
- Database (reaches `abar-dev` when the migration deploy is approved): the chat's functions are for the Edge Function only. The app calls none of them.

**App action:** none until the chat is released. Then: `POST <Supabase URL>/functions/v1/menu-chat` with `MenuChatInput`, the publishable key in `apikey` and the guest's token in `authorization`, and read the events with `chatEventReader()`. Draw an answer from the menu the app already has: dishes by id, grouped by `chatDishGroups`, with "+" only for `fits` or no verdict. When `confirm` is true, show `safety.allergenDisclaimer` and "Confirm with your server". Never write another sentence about allergens around it. Keep `session_id` for the next question.

## 0.2.23 (rewards guests get with points)

Each restaurant sets several rewards with a price in points, 1,000 to start with (Shajeed, 2026-12-18). The guest picks the one they want; nothing is given by itself when a balance reaches a price. Additions only, and one reworded line.

- Database (reaches `abar-dev` when the migration deploy is approved):
  - `get_my_points(p_slug)` (signed in): the caller's points at each restaurant they joined, newest visit first, each with the rewards on offer there, cheapest first (`MyPoints`). With `p_slug`, that restaurant alone, also before they joined it. A paused restaurant keeps the points and lists no rewards. `cents_per_point` says how points are earned (10 is 10 points per dollar; null gives none).
  - `claim_points_reward(p_offer_id, p_points_price, p_request_id)` (POST): takes the points and gives the reward, together or not at all (`ClaimPointsRewardResult`). Send the price the guest saw and one new id per purchase, and keep the id for retries: the same id answers with the same reward and takes nothing more. No points are taken with an error: `not_enough_points`, `price_changed` (with the new price), `unavailable` (stopped, ended, or the restaurant is not live) or `sign_up_needed` (as `claim_welcome` says it).
  - The reward is an ordinary one: in `get_my_rewards()`, with a code staff redeem, and of the kind `custom`, so older apps show it too. `get_my_rewards()` has a new column, `points_spent` (null for a gift). `reward_description` may be empty for these.
  - A reward now keeps the title and description it was given with, when the restaurant changes the offer later.
  - For the dashboard only: `get_points_rewards`, `save_points_reward`, `set_points_reward_active`.
- Schemas (`/schemas`): `PointsReward`, `RestaurantPoints`, `MyPoints`, `ClaimPointsRewardInput`, `ClaimPointsRewardResult`, `CLAIM_POINTS_REWARD_ERRORS`, and `MyReward.points_spent` (optional). For staff screens, `ManagedPointsReward`, `PointsRewardsPage`, `PointsRewardInput`, `PointsRewardChangeResult`, `POINTS_REWARD_ERRORS`, and `StaffReward.points_spent`.
- Rules: `nextPointsReward(balance, rewards)`: the cheapest reward the guest cannot afford yet, which progress counts toward; null when they can have any.
- Constants: `DEFAULT_POINTS_PRICE` (1,000), `DEFAULT_POINTS_REWARD_EXPIRY_DAYS` (30), `MAX_POINTS_PRICE`, `MAX_POINTS_REWARDS` and the form's limits.
- Copy (`/copy/app`): `points.*`, every word of the list, the confirmation, the result and the errors.
- **Reworded:** `app.onboarding.rewards.body` in `en` speaks of points on what a guest spends, not of visits.

**App action:** in the Rewards tab, list each restaurant's rewards from `get_my_points()` with `points.balance`, and show `points.toGoFor` for `nextPointsReward()`. "Get it" asks first (`points.confirm.*`), because the points are gone once it goes through; then call `claim_points_reward` with the price on the screen. On `price_changed`, show the new price and ask again. Show `points_balance` from the answer, and open the reward. The balance also moves on `pointsTopic(guestId)`, with `reason` `redeem` and a `delta` below zero.

## 0.2.22 (the account's QR code, and points for a bill)

A guest who did not order with Abar shows their account's QR code when they pay; the cashier scans it, types the bill and the guest gets their points (Shajeed, 2026-12-18). Additions, and one change to how counts are written.

- Database (reaches `abar-dev` when the migration deploy is approved):
  - `get_my_account_code()` (signed in; POST): the caller's code, 8 characters, the same one at every restaurant for as long as the account exists. Null without a guest profile. It only lets staff give points, never take them.
  - **A live "points" moment:** every change of a guest's points is sent as `{ operation: 'INSERT', record: { restaurant_id, delta, reason, points_balance } }` on the private Realtime topic `points:<guest id>`. Only that guest can join it. `reason` is `bill` for a scanned account, `order` for a served order; `delta` is negative when points are taken back or spent.
  - Staff screens only: `find_guest`, `add_bill`, `undo_bill`, and `get_redeem_screen` with `cents_per_point`.
- Rules: `accountQrPayload(code)` is what the QR code holds (`abar://guest/<code>`); `formatAccountCode(code)` writes it as `ABCD-EFGH` for the text under it. Also `isAccountCode`, `normalizeAccountCode`, `parseAccountQrPayload`.
- Schemas (`/schemas`): `AccountCode`, `PointsBroadcast`, `pointsTopic(guestId)`; for staff screens, `FindGuestResult`, `AddBillResult`, `UndoBillResult`, `BillReceipt`, `RecentBill`, `AccountCodeInput`, `AddBillInput`, `ACTIVITY_RESULTS`. The `points_reason` enum has a new value, `bill`.
- Constants: `ACCOUNT_CODE_LENGTH` (8), `MAX_BILL_CENTS`, `BILL_UNDO_MINUTES`.
- Copy (`/copy/app`): `accountCode.*` (title, "Show my code", what it is for, the points that arrived).
- **Changed:** a `{count}` from 1,000 up is written with a comma ("1,280 points") by `t`, `tPlural`, `tApp` and `tAppPlural`. Other numbers are as before.

**App action:** show the code as a QR code (`accountQrPayload`) on a screen that is quick to reach, with `formatAccountCode` under it for staff to type, at full brightness, and keep the last code on the phone so it shows without a connection. While that screen is open, join `pointsTopic(guestId)` as a private channel and show `accountCode.earned` when points arrive; read `get_my_restaurants()` again when the app comes back, since a broadcast can be missed. The app's own scanner can ignore `abar://guest/` codes. Rewards bought with points are in 0.2.23.

## 0.2.21 (redeeming at the counter, points by spending, offers per channel)

Mostly additions. The removals below are words and fields nothing in the app reads (checked the app's code).

- Database (reaches `abar-dev` when the migration deploy is approved):
  - Staff redeem rewards on the Orders screen with a PIN (DATA_MODEL, "Staff and redeeming"). Web only, except the next line.
  - **A live "redeemed" moment:** when a reward's status changes, its guest gets `{ operation: 'UPDATE', record: { id, restaurant_id, status, redeemed_at } }` on the private Realtime topic `reward:<reward id>`. Only that guest can join it.
  - **Points follow spending** (Shajeed, 2026-12-18): a served order earns 1 point per 10 cents of its subtotal, so $1 is 10 points, unless the restaurant sets another rate. Redeeming a reward earns none. `points_balance` in `get_my_restaurants()` moves when an order is served. An order placed without an account earns nothing.
  - Two new offers wordings, `offers-email-2026-12` and `offers-sms-2026-12`, one per switch.
- Schemas (`/schemas`): `RewardBroadcast` and `rewardTopic(rewardId)`; for staff screens, `RedeemScreen`, `UnlockRedeemResult`, `StaffReward`, `CheckRewardResult`, `RedeemRewardResult`, `REWARD_REFUSALS`, `REDEMPTION_RESULTS`, `RedemptionActivity`, `StaffPage`, `StaffMember`, `StaffChangeResult`, `STAFF_ERRORS`, `StaffPin`, `StaffName`. **Changed:** `RestaurantSettings.pointsPerVisit` is now `centsPerPoint` (0 gives no points); `RedeemRewardInput` has `minSpendConfirmed` instead of `pin`.
- Rules: `pointsForSpend(cents, settings)` shows what an order will earn (the database decides); `isStaffPin`, `isEasyPin`.
- Constants: `DEFAULT_CENTS_PER_POINT` (10), `MAX_POINTS_PER_SPEND`, and the staff limits (`STAFF_PIN_MIN_LENGTH`, `STAFF_PIN_MAX_LENGTH`, `MAX_STAFF`, `PIN_LIMIT`, `REWARD_CODE_LIMIT`...).
- Consent: `offersConsent(channel, restaurantName)` gives the sentence to show and the `version` to send for one restaurant's email or text offers. `promoConsentText` is unchanged and stays with the sign-up box, which covers both.
- Copy (`/copy/app`): `account.email.confirm` ("Confirm email"); `account.dietary.title` and `account.dietary.body`. Each choice's label is the menu's own, `tags.<code>` in `en`.
- Copy: a new entry point, `@tekmadev/abar-shared/copy/legal` (`tLegal()`, `legalEn`), holds the text of `/privacy` and `/terms`, word for word. **Removed from `en`:** `privacy.*` and `terms.*` (moved there), `redeemResult.*` and `areas.dashboard.*` (now staff copy, reworded). `legal.*` stays in `en`.

**App action:** on the reward screen, join `rewardTopic(reward.id)` as a private channel while the code is showing, and show "redeemed" when `status` is `redeemed`; read `get_my_rewards()` again when the app comes back, since a broadcast can be missed. On the account screen's offers switches, show `offersConsent(channel, name).text` and send its `version` to `update_consent`, instead of the `promo-*` wording. Points replace stamps: show a balance and what the next reward costs, not a number of visits, and promise no points for a visit. Rewards bought with points are not in this release; they come with their own functions and a changelog entry.

## 0.2.20 (recently opened restaurants for the Scan tab)

Additions only.

- Database (reaches `abar-dev` when the migration deploy is approved):
  - `record_restaurant_open(p_slug)` (any signed-in account, anonymous sessions too; POST): the caller opened this restaurant. Live and paused restaurants only; an unknown slug or a draft changes nothing and is not an error. Each account keeps its newest 10. It is not joining: no guest profile, visit or consent. The web's menu page already calls it for signed-in browsers.
  - `get_my_recent_restaurants(p_limit)` (the same accounts): the restaurants the caller opened lately, newest first, live and paused only. `p_limit` 1 to 10, default 3.
  - `redeem_merge_ticket` also moves them, so opens before signing in carry over. Its answer is unchanged.
- Schemas (`/schemas`): `MyRecentRestaurant` (`slug, name, logo_path, theme, page_theme, status, last_opened_at`) and `MAX_RECENT_RESTAURANTS` (10).
- Copy (`/copy/app`): `scan.recent.title` ("Recently opened") and `scan.recent.open` ("Open {restaurant}", each row's screen reader label).

**App action:** call `record_restaurant_open` each time a restaurant's page opens (scan, typed code or link), after it loads, and ignore its failures. On the Scan tab, list `get_my_recent_restaurants()` under `tApp('scan.recent.title')`, each row opening that restaurant, and show nothing when the list is empty. Read it again when the tab comes back into view. Diners may remove a row with a delete on `recent_restaurants` (their own rows only) if the app offers it.

## 0.2.19 (the app's account screen)

Everything the app's "Your account" screen reads and the rules behind it. Additions, and two changes below.

- Database (reaches `abar-dev` when the migration deploy is approved):
  - `get_my_account()` (signed in, not anonymous): the screen in one call, `MyAccount`, or null before the guest profile exists.
  - `get_my_orders(p_limit, p_before, p_active_only)` (anonymous sessions too): the caller's orders, newest first, each a `PlacedOrder` with its restaurant's `name`, `slug` and `timezone` (`MyOrders`). `p_limit` 1 to 50, default 20; for the next page pass the last order's `created_at` as `p_before`; `p_active_only` keeps new, accepted, preparing and ready orders, for Home.
  - The account email rule (DATA_MODEL, "The account email"): Google's verified email replaces a typed one; a new email counts once its link is opened; disconnecting Google keeps the email; a typed email never replaces a confirmed one. `guests.email_confirmed_at` is new. A confirmed number change (`updateUser({ phone })`, then `verifyOtp` with type `phone_change`) moves `guests.phone_e164` too.
  - `update_consent` refuses a restaurant's offers wording (`promo-sms-2026-12`, `promo-email-2026-12`) without a restaurant (22023). Offers are per restaurant.
  - **Changed:** diners can no longer update `guests.email` directly; change it with Supabase Auth's `updateUser({ email }, { emailRedirectTo })`. Nothing wrote it directly (checked the app and the web).
- Schemas (`/schemas`): `MyAccount`, `MyConsent`, `MyRestaurantConsents`, `MyOrder`, `MyOrders`, `ACTIVE_ORDER_STATUSES`, `MAX_MY_ORDERS_PAGE` (50). **Changed:** `UpdateGuestProfileInput` no longer takes `email`, for the same reason. Nothing sends it, so this stays a patch release and 0.3.0 stays the French release.
- Copy: a new entry point, `@tekmadev/abar-shared/copy/app`, for words only the app shows, read with `tApp()` and `tAppPlural()` (types `AppCopyKey`, `AppPluralKey`, `AppCopyVars`, `AppPluralVars`). Web pages never import it, so its words stay off the diner pages' script budget. It holds `account.*` for the account screen. English only.
- Copy: `staffEn.access.start.table` (`title`, `body`), the team access page's link to a table's QR code (`ABAR_TEAM_TABLE_CODE`). Web only.

**App action:** build the account screen on `get_my_account` and `get_my_orders`, with words from `tApp('account.…')`. Change the email with `updateUser({ email })` and show `account.email.pending` (and `account.email.pendingCurrent` while `email_pending_current_link` is true); change the number with `updateUser({ phone })` and `verifyOtp({ type: 'phone_change' })`; disconnect Google with `unlinkIdentity` only when `google.can_disconnect`. Offers switches call `update_consent` with the restaurant's id and the `promo-*` wording. Read the profile again after any change. No delete button yet, and no "We email you when…" line until security notices are on (OPEN_QUESTIONS Q77, Q80).

## 0.2.18 (the team access page's words move to staff copy)

- Copy: the team access page's words (`abar.food/access`, before launch) moved from `en.access` to `staffEn.access` (`@tekmadev/abar-shared/copy/staff`, read with `tStaff()`), so diner pages no longer download them. `access.open` is gone; `access.start.*` is new: once a browser has team access, the page lists what there is to test, each with its full address.

**App action:** none; the app does not show the team access page.

## 0.2.17 (rewards carry their restaurant's currency and time zone)

- Database (reaches `abar-dev` when the migration deploy is approved): `get_my_rewards()` also returns the restaurant's `currency` (such as `CAD`) and `timezone` (such as `America/Toronto`), named as `get_restaurant_profile()` and the published menu name them. The other columns are unchanged.
- Schemas (`/schemas`): `MyReward` has `currency` and `timezone`, both optional, so rows from a database before this migration still read.

**App action:** show a reward's minimum spend in `currency` and its dates in `timezone` when offline; fall back to the cached restaurant profile when they are missing.

## 0.2.16 (staff copy apart from diner copy)

- Copy: the Orders screen's words moved from `en.ordersScreen` to `staffEn.ordersScreen` in a new entry point, `@tekmadev/abar-shared/copy/staff`, read with `tStaff()` and `tStaffPlural()` (types `StaffCopyKey`, `StaffPluralKey`, `StaffCopyVars`, `StaffPluralVars`). `en` is one object, so every web page that uses `t()` in the browser downloaded the kitchen's words too, which put a diner page over its script budget. `@tekmadev/abar-shared/copy` does not import the staff entry, so diner pages never load it. Staff redeem (W7) and dashboard copy go in `staffEn` as well.
- Copy: the key helpers both entries share are public types now: `CopyPaths`, `CopyValueAt`, `CopyPlaceholders`, `CopyPluralPaths`. Nothing else in `@tekmadev/abar-shared/copy` changed.

**App action:** none; the app does not show the Orders screen's words.

## 0.2.15 (the restaurant's Orders screen, W6b)

The Orders screen (orders.abar.food, section 11 of the build plan): a tablet or any browser the owner sets up once shows the restaurant's orders live and moves them on. Additions, and one change for diners below.

- Database (reaches `abar-dev` when the migration deploy is approved): an Orders screen is an anonymous Supabase Auth session tied to a row of `devices` (`devices.auth_user_id`, new). `start_device_pairing(p_restaurant_id, p_label)` (an owner or manager, not anonymous) answers a one-time code good for `DEVICE_PAIRING_MINUTES` (10); `complete_device_pairing(p_code)`, called by the screen's anonymous session, makes it the restaurant's screen (`DevicePairingResult`). `get_orders_board()` answers the screen's `OrdersBoard` (null for anyone else), `set_order_status(p_order_id, p_from, p_to, p_reason)` moves an order one step for a screen or a member (`SetOrderStatusResult`; cancelling needs a reason, which the diner sees), and `leave_orders_screen()` signs a screen out. A screen may join its restaurant's `orders:<restaurant id>` topic. `get_managed_restaurants()` lists the restaurants the caller runs (`ManagedRestaurant`).
- Schemas (`/schemas`): `ManagedRestaurant`, `ManagedRestaurants`, `MEMBER_ROLES`, `DeviceLabel`, `DEVICE_PAIRING_ERRORS`, `OrdersDevice`, `DevicePairingResult`, `OrdersBoard`, `SET_ORDER_STATUS_ERRORS`, `SetOrderStatusInput`, `SetOrderStatusResult`.
- Rules (`/rules`): `kitchenOrderStage(status)` and `kitchenNextStep(status)` (the one button on an order card: Accept, Mark ready, Served). **Changed:** `dinerOrderStep('accepted')` is now `'preparing'`, not `'received'`: the screen's one tap on Accept starts the order, and the diner sees that.
- Constants: `MAX_DEVICE_LABEL_LENGTH` (60), `DEVICE_PAIRING_MINUTES` (10), `MAX_DONE_ORDERS_ON_BOARD` (100).
- Copy: `ordersScreen.*` for the screen (English only).

**App action:** none needed; if the app shows an order's steps with `dinerOrderStep`, an accepted order now reads "Preparing", which is what the diner should see.

## 0.2.14 (placing an order and following it, W6a)

Diners can order from the menu (A6) and follow the order (A7). Only additions, except the one change to `priceCart` below.

- Database (reaches `abar-dev` when the migration deploy is approved): `place_order(p_order jsonb)` takes a `PlaceOrderInput` as JSON and answers a `PlaceOrderResult`. It prices every line again from the published menu, checks the restaurant (live, ordering on, open by its hours; no hours means open), the table and a limit of 5 orders per account in 10 minutes (`ORDER_RATE_LIMIT`), and lists every problem at once. The same `idempotencyKey` again answers the first order with `replayed: true`. `tableId` (from a QR code) wins over `tableLabel` (typed); a typed number must be one of the restaurant's active tables, matched without case or outer spaces, except at a restaurant with no tables set up, which keeps it as typed (Q69). `get_my_order(p_order_id uuid)` reads one of the caller's orders back (`PlacedOrder`, or null). Both need a signed-in caller; anonymous sessions can order. Every new order and status change is broadcast on the private Realtime topics `order:<order id>` (its diner) and `orders:<restaurant id>` (the restaurant's members) as an `OrderBroadcast` (no lines, notes or diner).
- Schemas (`/schemas`): `PlacedOrder`, `PlacedOrderItem`, `PlaceOrderResult`, `PlaceOrderIssue` (`PLACE_ORDER_ISSUE_CODES`: the cart codes plus `restaurant_unavailable`, `ordering_off`, `restaurant_closed`, `table_not_found`, `table_required`, `too_many_orders`), `OrderBroadcast`, `orderTopic(id)` and `restaurantOrdersTopic(id)`. `PlaceOrderInput.tableLabel` is new (optional, up to `MAX_TABLE_LABEL_LENGTH`, 30).
- Rules (`/rules`): `priceCart` now refuses a line whose unit price passes `MAX_PRICE_CENTS` (`subtotal_too_large`), as the database does.
- Constants: `MAX_TABLE_LABEL_LENGTH`, `ORDER_RATE_LIMIT`.
- Copy: `cartIssue.*` for the six new codes; `order.progress`, `order.liveHint`, `order.backToMenu`, `order.loadError`, `order.notFoundTitle`, `order.notFoundBody`, `order.numberLabel`, `order.numberShort` (`{number}`) and `order.quantity` (`{count}`).

**App action:** place orders with `supabase.rpc('place_order', { p_order })` and parse the answer with `PlaceOrderResult`; keep one `idempotencyKey` per checkout attempt until it succeeds. Show `PlaceOrderIssue`s where the diner fixes them (`line` is the index of the line sent, -1 for the whole order). Follow an order on `supabase.channel(orderTopic(id), { config: { private: true } })` after `supabase.realtime.setAuth()`, and read it again with `get_my_order` on each broadcast and when the app comes back to the front. Orders placed with an anonymous session move to the account with the existing merge ticket (`create_merge_ticket` before sign-in, `redeem_merge_ticket` after; `orders_moved` counts them).

## 0.2.13 (one word for the welcome gift)

- Copy: the welcome gift sign-up's last button says "Claim my gift" (`welcome.getReward`), and "Claiming your gift..." while it works (`welcome.gettingReward`), the same words as the menu's "Claim my gift". Wording only; the keys are unchanged.

**App action:** none; the app does not show these keys.

## 0.2.11 (the app's Rewards tab)

- New copy keys under `app.rewards` for the app's rewards wallet (M5): `tabs.active`, `tabs.used`, `tabs.expired`, `emptyUsed`, `emptyExpired`, `showToStaff`, `showingToStaff`, `howItWorks`, `howItWorksSteps.order`, `howItWorksSteps.show`, `howItWorksSteps.takeOff` (show the three steps in that order), `savedOffline`, `loadFailed` and `updatedAt` (`{time}`). English only: French comes for every key at once in 0.3.0.

**App action:** use them on the Rewards tab. Only additions.

## 0.2.10 (times of day, the same in every browser)

- New copy keys `timeOfDay.am` and `timeOfDay.pm` (`{time}`): "10 p.m.", "11:30 a.m.". The web writes opening hours and reward hours from them instead of the browser's locale data, which differs between engines (Safari writes "10 PM", the server "10 p.m.") and made React redraw the menu after it loaded.

**App action:** none needed. The app can use them if its times should match the web's wording.

## 0.2.9 (linking Google to a phone account)

A diner who signed up with their number can add Google to that account instead of getting a second one (docs/DATA_MODEL.md, "Linking Google to a phone account"). Only additions.

- Database (reaches `abar-dev` when the migration deploy is approved): `create_merge_ticket()` also works for an account that signed in only with Google (no confirmed phone, only Google identities, no guest profile, no restaurant role). `redeem_merge_ticket(token)` from such a ticket, by a caller with a confirmed phone, also moves the Google sign-in to the caller, deletes the empty Google-only account, and gives the caller Google's verified email as its confirmed sign-in email when it has none. It now also answers `google_linked`: true when Google moved, false otherwise (anonymous tickets, a caller without a phone, an unconfirmed email of the caller's own, or Google's email used by another account). Several tickets can be redeemed in a row by the same caller, such as an anonymous session's and then the Google account's.
- Schemas (`/schemas`): `RedeemMergeTicketResult` has `google_linked` (boolean; read as false from a database without it).
- New copy keys:
  - `app.profile.google.*`: `title`, `connect`, `connectedAs` (`{email}`), `disconnect`, `disconnectTitle`, `disconnectBody`, `connected`, `disconnected`, `alreadyUsed`, `failed`, `linkedAfterSignIn`.
  - `welcome.linkCodeBody` (`{phone}`), `welcome.googleLinked`, `welcome.googleNotLinked` (the web's claim page).

**App action:** after redeeming a ticket from a Google-only session, show `app.profile.google.linkedAfterSignIn` when `google_linked` is true. Profile's "Connect Google" can use Supabase's `linkIdentity` ("Allow manual linking" is on for abar-dev): Supabase itself sets a missing email from Google and refreshes the providers, and refuses with `identity_already_exists` when that Google account is already its own Abar account, where the ticket path above joins them.

## 0.2.8 (Abar on Instagram)

- `ABAR_INSTAGRAM_URL` (`https://www.instagram.com/abar.food`) and the copy `social.instagram` ("@abar.food on Instagram"). The site links to it at the foot of the opening-soon page.

**App action:** none needed. Use both if the app links to Abar's Instagram, for example on the profile screen.

## 0.2.7 (sign-up and the welcome gift)

Everything the web's welcome gift (W4) uses, and the app will too: finishing sign-up with an email and the terms, claiming a restaurant's welcome gift once per phone number, the optional offers box, reading your rewards, and the copy for those screens. Only additions; the old claim schema stays until 0.3.0.

- New database functions, in `Database['public']['Functions']` from `/db` (they reach `abar-dev` when the migration deploy is approved). Each acts for the signed-in caller, a real account with a confirmed phone (not an anonymous session); errors carry `42501` (not allowed) or `22023` (bad argument).
  - `complete_sign_up({ p_first_name, p_email, p_terms_version, p_privacy_version, p_source, p_birthday_month?, p_birthday_day? })` returns the guest id. Creates the guest profile if needed (from the confirmed number), sets the first name and the email (trimmed, lowercased, at most 254 characters), sets the birthday when both month and day are given (February 29 allowed; leaving them out keeps a saved birthday), and records that the caller accepted these versions of the terms and the privacy notice. `p_source` is `web_sign_up` or `app_sign_up`. Send `LEGAL_VERSIONS.terms` and `LEGAL_VERSIONS.privacy`; the database refuses versions it does not know (`public.legal_versions`). Safe to call again: it updates the details and records the acceptance again.
  - `claim_welcome({ p_slug, p_source, p_promo_wording_versions?, p_qr_code? })` returns one row `{ result, reward_id }`; parse it with `ClaimWelcomeResult`. `p_source` is `web_claim` or `app_claim`. Pass `PROMO_CONSENT_VERSIONS` when the offers box is ticked, and nothing (or `[]`) when it is not. `p_qr_code` is the code the diner scanned, if any; one from another restaurant is ignored. The results (`CLAIM_WELCOME_RESULTS`):
    - `claimed`: a new reward, valid for the offer's `expiry_days`; its rules are copied from the offer.
    - `already_claimed`: this number already has this restaurant's welcome gift (active, used or expired); `reward_id` is that reward. Calling twice is safe.
    - `claimed_on_another_account`: this number's gift went to another account (an older guest profile with the same number). Nothing is written.
    - `no_offer`: the restaurant has no active welcome gift right now. `unavailable`: no live restaurant at that address.
    - `sign_up_needed`: call `complete_sign_up` first (no email or no accepted terms yet).
  - `get_my_rewards()` returns the caller's rewards with their offer and restaurant, active and unexpired first, then newest; parse each row with `MyReward`. A reward past `expires_at` may still say `active`: use `effectiveRewardStatus`.
  - New tables `legal_versions` (no client access) and `legal_acceptances` (a diner reads their own). New enum `legal_acceptance_source`.
- Consent (`/consent-wordings`, also in the root entry): `CONSENT_WORDINGS.promoSms` (`promo-sms-2026-12`) and `promoEmail` (`promo-email-2026-12`), one statement for both channels; `PROMO_CONSENT_VERSIONS`, and `promoConsentText(restaurantName)` to show it with the restaurant's name in place. **The wording is a draft until Shajeed approves it**; it is not final before 0.2.7 itself is published.
- Schemas (`/schemas`): `SignUpDetailsInput` (`firstName`, `email`, `birthday` as `BirthdayMonthDay` or null, `acceptTerms: true`), `WelcomeClaimInput` (`restaurantSlug`, `promoConsent`, `qrCode`), `PhoneCodeRequestInput` and `PhoneCodeVerifyInput` (a +1 number and the texted digits), `CLAIM_WELCOME_RESULTS` with `ClaimWelcomeResult`, `MyReward`, `LEGAL_ACCEPTANCE_SOURCES`, and `ReadPageTheme` (now exported).
- Deprecated: `ClaimWelcomeInput` (the first draft, with `firstName` and `smsConsent`; nothing sends it). It goes in 0.3.0.
- New copy keys:
  - `welcome.*` (A1, A2): `badge`, `offerTitle`, `claim`, `validFor` (counted), `menuBar` (`{offer}`), `signUpTitle`, `signUpBody`, `google`, `or`, `googleFailed`, `acceptTerms.{label, terms, privacy}` (`{terms}` and `{privacy}` are links), `termsRequired`, `detailsTitle`, `detailsBody`, `email`, `emailHint`, `emailInvalid`, `birthday`, `birthdayHint`, `birthdayMonth`, `birthdayDay`, `birthdayInvalid`, `getReward`, `gettingReward`, `phoneTitle`, `phoneBody`, `numberHasAccount`, `useNumber`, `signedInAs` (`{name}`), `notYou`, `signOut`, and `results.{claimed_on_another_account, no_offer, unavailable}`.
  - `reward.*` (A3): `metaTitle` (`{restaurant}`), `readyTitle`, `alreadyTitle`, `forName` (`{name}`), `showServer`, `seeMenu`, `saveToApp`, `rules.{minSpend, dineIn, days, hours}`, `redeemed` (`{date}`), `expired` (`{date}`), `void`, `notFoundTitle`, `notFoundBody`. `reward.ready` and `reward.stamps` are unchanged.
  - `appSoon.{title, body}`: shown where the app would open, until it is in the stores.
  - Asked for by the app: `app.item.updateOrder` (`{price}`), the dish sheet's button when changing a dish already in the order, and `cart.cleared`, the toast after `cart.clear`, shown with `common.undo`.
  - `consent.promo`: the offers statement, with `{restaurant}`.
  - English only: French comes with 0.3.0.

**App action:** none needed to keep working. Use `app.item.updateOrder` in place of `common.save` when editing a line, and `cart.cleared` in place of `cartIssue.cart_empty` after clearing the order. For sign-up (M2 follow-up): after the phone code, ask for the email (required), an optional birthday, and the terms box (required), then call `complete_sign_up` with `p_source: 'app_sign_up'`. Before 0.2.7 is final this is a prerelease (`0.2.7-next.N`, under the `next` tag): try it, but pin the final version once it is out.

## 0.2.6 (menu rules, cart, order and chat copy)

The rules a restaurant's page uses to show its menu move here from the app, so the web menu (W5a) and the app draw the same thing; and the copy the app asked for its cart, order status and menu questions (M4). Only additions.

- Rules (`/rules`, also in the root entry), the app's own `menu-model.ts`, `item-selection.ts` and `opening-hours.ts` with their tests:
  - Menu: `buildMenuModel(menu, now, query?)` (sections with the state of each dish now, popular dishes first under `POPULAR_SECTION_ID`, search over names, descriptions and section names), `dinerTags(item)` (warnings first; a dish whose allergens are not all confirmed loses every "free of" and diet tag and gets "Ask staff"), `priceLabel`, `itemState`, `isServing`, `searchText`, `findItem`, and the types `DinerTag`, `PriceLabel`, `ItemState`, `SectionView`, `ItemView`, `MenuRow` and `MenuModel`.
  - Dish choices: `initialSelection`, `selectVariant`, `toggleOption`, `canPick`, `pickedIn`, `isSingleChoice`, `setQuantity`, `checkSelection`, `groupIssue`, `toCartLine`, and the types `ItemSelection` and `SelectionCheck`.
  - Opening hours: `openingStatus(hours, moment)` (open until, opens at, opens on a later day, closed), `formatTimeOfDay(minutes, locale)` and `weekdayName(day, locale)`.
- New copy keys:
  - `cart.*` (B8): `title`, `table` (`{table}`), `noTable`, `tableLabel`, `change`, `notesLabel`, `notesPlaceholder`, `allergyHint`, `subtotal`, `priceNote`, `payAtTable`, `payAtTableBody`, `placeOrder` (`{price}`), `sending`, `lineRemoved` (`{item}`, shown with `common.undo`), `editLine`, `lineChoices` (`{choices}`), `clear`, `emptyBody`, `emptyAction`, `itemsChanged`, `failed`, `orderingNotOpen`.
  - `order.*` (A7, B9): `statusDetail.{received, preparing, ready, served, cancelled}`, `placedTitle`, `placedBody` (`{number}`), `number` (`{number}`), `activeTitle` (`{restaurant}`; its button is `cart.viewOrder`).
  - `chat.*` (B7): `title`, `open`, `prompts.{popular, vegetarian, notSpicy, noNuts}`, `placeholder`, `send`, `talkToStaff`, `preferences`, `limitReached`, `error`. Answers about allergens or diets end with `safety.allergenDisclaimer` and `safety.confirmWithServer`.
  - `menu.*` (web only): `sections`, `linkCopied`.
  - English only: French comes with 0.3.0.

**App action:** update to 0.2.6. Replace `src/features/restaurant/menu-model.ts`, `item-selection.ts` and `opening-hours.ts` with the shared rules (same behavior; their tests now live here), and use the new `cart.*`, `order.*` and `chat.*` keys for M4.

## 0.2.5 (web copy: team access)

Copy for the web's team access page (`/access`) only, which the Abar team uses before launch. Nothing was removed or renamed.

- New `access.*`: `metaTitle`, `title`, `body` (`{days}`), `codeLabel`, `submit`, `wrong`, `rateLimitedTitle`, `rateLimitedBody`, `off`, `granted`, `grantedHint` (`{days}`), `open` and `signOut`.

**App action:** none.

## 0.2.4 (restaurant page colors)

A restaurant's whole page now takes its colors, not only the header and buttons (Shajeed, 2026-12-14; design brief 5.3). Page colors live in a new field next to `theme`, so older app builds, whose `RestaurantTheme` schema is strict, keep reading profiles. Only additions.

- New database column and return field, in `/db` (they reach `abar-dev` when the migration deploy is approved): `restaurants.page_theme`, returned by `get_restaurant_profile` and `get_my_restaurants` right after `theme`. It is `null` for a restaurant without page colors. Only server code writes it.
- Schemas (`/schemas`):
  - `PageTheme`: `{ scheme: 'light' | 'dark', bg, surface, sunken, ink, muted, line, primarySoft }`, all `#RRGGBB`, strict, checked for contrast on its own (`pageColorIssues` without a primary).
  - `RestaurantAppearance`: `{ theme, page_theme }`, which also checks the theme's `primary` on the page. Use it where both are written together (the owner's theme picker, server code).
  - `RestaurantProfile` and `MyRestaurant` gain `page_theme`. A value the app cannot read (a newer shape, a failing check) is read as `null`, so the rest of the profile still parses.
- Tokens (`/tokens`, also in the root entry and `/theme`): `PageColors`, `PageScheme`, `PAGE_SCHEMES`, `PAGE_COLOR_KEYS`, `abarPage(primarySoft)` (Abar's light page), `StatusColors`, `STATUS_COLOR_KEYS` and `pageStatusColors.light` / `.dark`: `success`, `successSoft`, `onSuccess`, `reward`, `rewardSoft`, `onReward`, `danger`, `dangerSoft`, `onDanger`, `focus` and `scrim` for each scheme. Light is Abar's existing set; dark is new, checked against dark pages. `pageToCssVariables(colors)` for the web. The demo theme `noir` now has dark page colors (`demoThemes.noir.page`); the seed's Noir has them too.
- Theme rules (`/theme`, also in the root entry): `pageColorIssues(page, primary?)` lists every failing pair (`ink` and `muted` on bg, surface, sunken and primarySoft at 4.5:1; the scheme's success and danger on the page at 4.5:1; `ink` on the soft status colors at 4.5:1; focus on the page at 3:1; with `primary`, primary on bg and surface at 3:1). `restaurantPageColors(theme.colors, page_theme)` returns every color a restaurant page uses: the theme, the page (or Abar's light page when there is none or it fails) and the scheme's status colors.

**App action:** update to 0.2.4. On the restaurant page, draw with `restaurantPageColors(profile.theme?.colors, profile.page_theme)` instead of the theme plus fixed Abar colors: background, cards, sunken areas, text, lines, status colors and focus all come from it, and the status bar follows `scheme`. Chips and dish tiles on that page use its `primarySoft` with its `ink`. Home cards and anything outside the restaurant page keep `theme.colors.primarySoft`, which stays light for older builds. Restaurants without page colors look the same as before.

## 0.2.3 (app updates)

What the app needs to offer updates: the copy for the prompts and the version line, and the newest build of each variant for installs that over-the-air updates cannot reach. Only additions.

- New database function, in `Database['public']['Functions']` from `/db` (it reaches `abar-dev` when the migration deploy is approved): `get_latest_app_release({ p_variant, p_platform })` returns zero or one row `{ version, build_number, install_url, min_supported_build, released_at }`, the highest build recorded for that variant (`development`, `preview` or `production`) and platform (`android` or `ios`). Parse it with `AppRelease`; the generated types say `number` for `min_supported_build`, which is `null` when every build still works. Anyone may call it, signed in or not. Builds are recorded after each upload (see Q49 in the web repo's open questions); until the first one, it returns no rows.
- Rules (`/rules`, also in the root entry): `appUpdateStatus(runningBuild, release)` returns `required` when the running build is below `min_supported_build`, `available` when a higher build exists, and `current` otherwise, including when there is no release or the running build is not a whole number from 1 up (a development client).
- Schemas (`/schemas`): `AppRelease`, `LatestAppReleaseInput`, `AppVersion`, and `APP_VARIANTS` and `APP_PLATFORMS` with their types `AppVariant` and `AppPlatform`.
- New copy keys:
  - `app.profile.appVersion` (`{version}`): the version line in Profile.
  - `app.update.*`: `check`, `checking`, `upToDate`, `downloading`, `failed`, `readyTitle`, `readyBody`, `restart`, `later` (an over-the-air update is ready after a restart), `installTitle` (`{version}`), `installBody`, `install` (a new build to download), `requiredTitle`, `requiredBody` (the running build no longer works). `readyBody` says the diner's order is kept, so keep the cart across the restart.
  - English only: French comes with 0.3.0.

**App action:** update to 0.2.3. Check for an over-the-air update with the `app.update.*` copy; for a new build, call `get_latest_app_release` with the app's variant and platform, parse with `AppRelease`, pass the running build number to `appUpdateStatus`, and open `install_url` from the `install` button.

## 0.2.2 (app scan and Home)

Everything the app needs for M3 from shared and the database: looking up a scanned or typed code, reading Abar links, photo URLs, the diner's restaurants for Home, and the copy for those screens. Only additions; nothing was removed or renamed.

- New database functions, in `Database['public']['Functions']` from `/db` (they reach `abar-dev` when the migration deploy is approved):
  - `resolve_qr_code({ p_code })` returns zero or one row `{ restaurant_slug, restaurant_name, table_id, table_label, kind }`; parse it with `ResolvedQrCode`. Anyone may call it, signed in or not. It reads the code the way `normalizeQrCode` does, counts one scan for a code it finds, and returns nothing for an unknown code, an inactive table or a restaurant diners cannot see. Counter and flyer codes have no table (`table_id` and `table_label` null, `kind` `counter` or `flyer`). `supabase.rpc()` sends POST, which this function needs because it writes.
  - `get_my_restaurants()` returns the signed-in diner's restaurants, newest visit first: `{ slug, name, logo_path, theme, status, visit_count, last_visit_at, points_balance }`; parse each row with `MyRestaurant`. Live and paused restaurants only. An anonymous session has no guest profile, so it gets no rows: show Home's empty state. Progress to the next reward is not there yet (the points rule comes with W4).
  - The generated types say `string` and `number` for columns that can be null (`table_id`, `table_label`, `logo_path`, `last_visit_at`); the schemas have the real nullability.
- QR codes (`/rules`, also in the root entry): `isQrCode`, `normalizeQrCode(input)` (upper case, spaces and dashes dropped, 6 to 12 characters of `CODE_ALPHABET`, otherwise `null`) and `formatQrCode(code)` (groups of four, `K7M3-QP2A`, as printed under the QR code). New constants `QR_CODE_MIN_LENGTH` and `QR_CODE_MAX_LENGTH`. "Enter restaurant code" takes the 8 characters printed under a table's QR code; pass what the diner typed through `normalizeQrCode`, then `resolve_qr_code`.
- Links (`/rules`): `parseAbarLink(input)` returns `{ kind: 'qr', code }`, `{ kind: 'restaurant', slug, table }` (`table` from `?t=`, or `null`) or `{ kind: 'reward', id }`, and `null` for anything else (show `app.scan.notAbar`). It accepts `https://abar.food` and `https://www.abar.food` (http too) and `abar://`, with paths `/q/<code>`, `/r/<slug>` and `/rewards/<id>`, and returns each value in its stored form. It does not use the `URL` class, which React Native only partly implements. Also `ABAR_SITE_URL`, `ABAR_APP_SCHEME`, `qrCodeLink(code)` and `restaurantLink(slug)` (for `app.restaurant.shareMessage`).
- Photos (`/rules`): `restaurantMediaUrl(supabaseUrl, path, size)` gives the public URL of a logo or item photo in the `restaurant-media` bucket, or `null` when there is none (show the no-photo tile). Sizes in `MEDIA_SIZES`: `card` 480 by 360 for menu cards, `sheet` 1200 by 900 for the item sheet, `logo` 256 square. There is no resizing on request (Supabase's free plan has none), so ask for the size closest to what you show. URLs never change what they show, so cache them for good. Also `RESTAURANT_MEDIA_BUCKET` and `isMediaPath`.
- Schemas (`/schemas`): `ResolvedQrCode`, `MyRestaurant`, and `QR_CODE_KINDS` (`table`, `counter`, `flyer`).
- New copy keys:
  - `app.scan.*`: `hint`, `flashlightOn`, `flashlightOff`, `enterCode`, `opening`, `notAbar`, `permissionTitle`, `allowCamera`, `deniedTitle`, `deniedBody`, `noCamera`. The body under `permissionTitle` is `app.permissions.camera`, and "Open Settings" is `app.pushPrimer.openSettings`.
  - `app.enterCode.*`: `title`, `hint`, `submit`, `invalid`. Label the field with `fields.code`.
  - `app.restaurant.*`: `dineIn`, `openUntil` (`{time}`), `closedNow`, `opensAt` (`{time}`), `opensOn` (`{day}`, `{time}`), `table` (`{table}`), `share`, `shareMessage` (`{restaurant}`, `{url}`), `servedBetween` (`{start}`, `{end}`), `notServedNow`, `soldOut`, `unavailable`, `priceFrom` (`{price}`), `noResults` (`{query}`), `noResultsHint`, `menuEmpty`, `loadError`, `savedMenu`, `notFoundTitle`, `notFoundBody`, `paused` (`{restaurant}`), `orderElsewhere`, `addedToOrder`, `cartOtherRestaurantTitle`, `cartOtherRestaurantBody` (`{restaurant}`), `cartOtherRestaurantConfirm`.
  - `app.item.*`: `addToOrder` (`{price}`), `required`, `chooseOne`, `chooseRange` (`{min}`, `{max}`), `calories` (`{count}`), `optionPrice` (`{price}`), `optionUnavailable`, `variantsTitle`, and the counted phrases `chooseUpTo`, `chooseAtLeast` and `includedFree` (read with `tPlural`).
  - `app.home.*`: `greetingMorning`, `greetingAfternoon`, `greetingEvening`, `hiName` (`{name}`), `myRestaurants`, `visitAgain`, `lastVisit` (`{date}`), `emptyTitle`, `emptyBody`, `scanCta`, `nearbyTitle`, `nearbyBody`, `loadError`, and the counted phrase `visits`.

**App action:** update to 0.2.2. Use `parseAbarLink` in the scanner and for incoming links, `normalizeQrCode` in "Enter restaurant code", then `resolve_qr_code`; `get_my_restaurants` on Home; `restaurantMediaUrl` for logos and photos.

## 0.2.1 (web copy: launch offer and why Abar)

Copy for the web's opening-soon page only. Nothing was removed or renamed.

- `leads.intro`, `leads.success.body` and `leads.confirmation.preheader` and `leads.confirmation.next.invitation` now say that restaurants that sign up early get a special launch offer with their invitation.
- New `launch.restaurants.*` (eyebrow, title and four points) and `launch.guests.*` (eyebrow, title and three points): why Abar, for restaurants first, then for guests. Each point has a title of up to four words and a body of up to six.
- `launch.forRestaurants` is no longer shown on the web and goes in 0.3.0.

**App action:** none.

## 0.2.0 (app sign-in support)

Everything the app needs for M2: phone sign-in, anonymous browsing before claiming, the first-name step, the push primer and Profile. New database functions, the push consent statement, copy, constants and schemas. One breaking change, to a schema nothing used yet (`UpdateConsentInput`).

- New database functions, in `Database['public']['Functions']` from `/db`. Call them with `supabase.rpc(name, args)`; each one acts for the signed-in caller, so none takes a user id. A "real account" below is one that signed in with a phone number, not an anonymous session.
  - `register_push_token({ p_expo_push_token, p_platform, p_app_version? })` returns nothing. Any signed-in session, anonymous ones included. Saves this phone's Expo token (`ExponentPushToken[...]` or `ExpoPushToken[...]`, at most 200 characters); a token saved for another account moves to the caller, and a disabled one is turned back on. `p_platform` is `ios` or `android`; `p_app_version` is optional, at most 40 characters.
  - `unregister_push_token({ p_expo_push_token })` returns nothing. Works signed in or not (knowing the token is the proof), so call it on sign-out. It disables the token; an unknown token is quietly ignored, a malformed one is an error.
  - `ensure_guest({ p_first_name })` returns the guest id. A real account with a confirmed phone. Creates the guest profile from the confirmed number and the trimmed first name (1 to 60 characters, no line breaks). An existing profile comes back unchanged and the name is ignored, so it is safe to call after every sign-in.
  - `update_consent({ p_restaurant_id, p_channel, p_granted, p_wording_version, p_source })` returns the new consent record's id. A real account with a guest profile (call `ensure_guest` first). `p_restaurant_id` null means Abar-wide; the generated type says `string`, so pass `null as unknown as string` for now. `p_source` is `web_settings`, `app_settings` or `app_push_primer`. `p_wording_version` must be a version the database knows, for the same channel: for push, `CONSENT_WORDING_VERSIONS.push`. A restaurant's own consent needs a visit or claim there first.
  - `create_merge_ticket()` returns a token of 64 lowercase hex characters. Anonymous sessions only. Single use, valid for 10 minutes, at most 5 open at once.
  - `redeem_merge_ticket({ p_token })` returns `{ orders_moved, orders_skipped, push_tokens_moved, chat_sessions_moved }`; parse it with `RedeemMergeTicketResult`. A real account only, and not the session that made the ticket. Moves the anonymous session's orders, push tokens and menu chats to the caller. An order the account already has from the same checkout attempt stays behind and is counted in `orders_skipped`.
  - Errors carry a Postgres code: `42501` when the caller may not do this (not signed in, an anonymous session, phone not confirmed, no guest profile, no visit or claim at that restaurant), `22023` for a bad argument (malformed token, bad first name, unknown wording version, wrong channel, unknown merge ticket), `23514` when a rule says no (such as too many open tickets, or a ticket that expired or was already used).
  - The `consent_source` enum gains `app_push_primer`. The two new tables, `consent_wordings` and `merge_tickets`, have no client access: use the functions.
- New `@tekmadev/abar-shared/consent-wordings` (also in the root entry): `CONSENT_WORDINGS`, `CONSENT_WORDING_VERSIONS` (`push: 'push-2026-12'`), `consentWording(purpose)` with the text, version, channel, locale and SHA-256, and the types `ConsentWordingPurpose` and `ConsentWording`. Show `consentWording('push').text` word for word and send only its version; the database records the hash itself. Never edit a statement in place: a changed statement gets a new version.
- New copy keys:
  - `signIn.*`: `phoneTitle`, `phoneBody`, `sendCode`, `codeTitle`, `codeSentTo` (`{phone}`), `changeNumber`, `resend`, `resendIn` (counted), `resendReady`, `codeResent`, `verify`, `rewardsFound` (counted), `nameTitle` and `nameBody`. The first-name field's label is the existing `fields.firstName`.
  - `signInError.*`: `invalid_phone`, `invalid_code`, `too_many_attempts`, `sms_failed`, `network`, `session_expired` and `unavailable`.
  - `consent.push`: the push consent statement (the same text as `consentWording('push').text`).
  - In `app`: `onboarding.*` (`skip`, `getStarted`, and `title` and `body` for `scan`, `ask` and `rewards`), `pushPrimer.*` (`title`, `body`, `turnOn`, `notNow`, `blocked`, `openSettings`, `exampleReward`, `exampleBirthday`), `notificationChannels.*` (`name` and `description` for the Android channels `orders`, `rewards` and `offers`), `profile.*` (`signIn`, `signInBody`, `signedInAs` (`{phone}`), `signOut`, `signOutTitle`, `signOutBody`, `deleteAccount`, `language`), `language.system`, `language.comingSoon` and `authGate.*` (`title`, `body`, `cta`). The existing `app.tabs`, `app.placeholder` and `app.permissions` keys are unchanged.
- New constants (`/constants`, also in the root entry): `SMS_RESEND_WAIT_SECONDS` (60, the same as Supabase Auth's `auth.sms.max_frequency`; a test checks `supabase/config.jsonc`) and `LOCALE_NAMES` (`{ en: 'English', fr: 'Français' }`, each language named in its own language). `LOCALES` is still `['en']`.
- New schemas (`/schemas`): `EnsureGuestInput` (with `FirstName`), `UnregisterPushTokenInput` (with `ExpoPushToken`), `RedeemMergeTicketInput` (with `MergeTicketToken`), `RedeemMergeTicketResult`, and the lists `CLIENT_CONSENT_SOURCES`, `CONSENT_CHANNELS` and `PUSH_PLATFORMS` (type `ClientConsentSource`). The input schemas use camelCase; map each field to its `p_` argument, such as `expoPushToken` to `p_expo_push_token`.
- `RegisterPushTokenInput` now matches the database exactly: tokens up to 200 characters, and `appVersion` is trimmed, at most 40 characters, and null when blank or left out (it may now be omitted). The function's generated type takes `p_app_version?: string`, so send `appVersion ?? undefined`.
- Breaking: `UpdateConsentInput` needs `source`, one of `CLIENT_CONSENT_SOURCES`. Nothing used it before this release, so no code has to change.
- Unchanged: tokens, themes, rules, and the phone helpers (still +1, Canada and the US).
- Coming in 0.3.0: French. `LOCALES` gains `fr`, the French copy arrives, and `app.language.comingSoon` will likely go.

**App action (M2):** bump to `@tekmadev/abar-shared@0.2.0` (exact version). Start the "send a new code" countdown from `SMS_RESEND_WAIT_SECONDS` and show it with `tPlural('signIn.resendIn', secondsLeft)`. After the code, call `ensure_guest` with the name from the first-name step (check it with `EnsureGuestInput`). When the number belongs to an account that already exists, call `create_merge_ticket()` while still in the anonymous session, sign in to that account, then call `redeem_merge_ticket` with the token, so the session's orders, push tokens and menu chats follow. On the push primer, show `consentWording('push').text`; after the phone's permission prompt, call `register_push_token` (check it with `RegisterPushTokenInput`) and record the answer with `update_consent` (`p_channel: 'push'`, `p_wording_version: CONSENT_WORDING_VERSIONS.push`, `p_source: 'app_push_primer'`, or `'app_settings'` from Profile). Call `unregister_push_token` on sign-out. Build the language row in Profile from `LOCALE_NAMES` and `app.language.*`.

## 0.1.1 (restaurant pre-sign-up)

The web's opening-soon page can collect restaurant leads (switched off until the steps in the web repo's RUNBOOK are done), and the web has a privacy notice and terms of use for it. Nothing existing was removed or renamed; the app needs nothing from this release yet.

- `@tekmadev/abar-shared/schemas`: `RestaurantLeadInput` (restaurant name, contact name, email, optional phone as E.164 and city, `acceptTerms`, which must be `true`, news opt-in, locale) with the same limits as the `restaurant_leads` table, and `normalizeLeadPhone`.
- `@tekmadev/abar-shared/constants`: `LEAD_LOCALES` (`en`, `fr`) and `LEAD_LIMITS`.
- New subpath `@tekmadev/abar-shared/business`: `BUSINESS_DETAILS` (legal name, mailing address, contact email `abar@tekmadev.com` and privacy contact of Tekmadev Innovations Inc., the company behind Abar), `missingBusinessDetails()` and `completeBusinessDetails()`.
- New subpath `@tekmadev/abar-shared/legal` (also in the root entry): `LEGAL_VERSIONS` (`terms-2026-12` and `privacy-2026-12`, the current versions of the terms of use and the privacy notice, which every lead records as accepted), `LEGAL_TEXT_SHA256` (the SHA-256 of each version's text with the business details filled in), `LEGAL_VERSIONS_IN_USE` (true from this release: leads may accept these versions, so CI keeps each version's text fixed) and the types `LegalDocument` and `LegalVersion`.
- New subpath `@tekmadev/abar-shared/consent`: `LEAD_CONSENT` (the versioned consent statements `invite-v3`, shown above the form's send button, and `news-v5`, the optional box for news and offers; both name the sender as Abar), `leadConsentWording(kind, business)`, which gives the exact text shown and its SHA-256, and `sha256Hex()`, a dependency-free SHA-256 that gives the same hash in Node, browsers, React Native and Deno.
- `@tekmadev/abar-shared/db`: types for `restaurant_leads` (with `terms_version` and `privacy_version`, the versions a lead accepted, and the optional `utm_*`, `referrer_host`, `device_class` and `browser_language`, where it came from) and its functions `submit_restaurant_lead`, `mark_restaurant_lead_notified` and `lead_keep_alive` (the daily keep-alive count).
- New copy keys: `a11y.newTab` (the description of a link that opens in a new tab), `leads.*` (the form, its "I'm interested" button `leads.reveal`, the required box `leads.acceptTerms.*` and its error `leads.errors.acceptTerms`, its states, the confirmation email each new restaurant gets (`leads.confirmation.*`, which repeats nothing the person typed and names the sender, the address and how to unsubscribe), and the optional emails to the Abar team, which name the accepted versions with `leads.notification.terms` and `leads.notification.privacy` and where the lead came from with `campaign`, `referrer`, `device` and `browserLanguage`: `leads.notification.*` lists every detail of a lead, with `backupSubject`, `backupIntro` and `backupWhat` for a lead the database could not take), `privacy.*` (the privacy notice, with sections on consent, use, providers and other sharing, visits, security, retention, rights, changes and contact; it mentions the confirmation email, says how a lead found us and on what device and language is kept, mentions the form's steps counted in PostHog, says a copy may be emailed to the Abar team and links to the terms with `privacy.termsLink`), `terms.*` (the terms of use), `legal.missing` (the marker for a missing business detail in drafts), `legal.copyright` (the copyright line at the foot of the opening-soon page) and `legal.privacyLink` and `legal.termsLink` (the links to both pages at the foot of the opening-soon page).

**App action:** none. These statements are for the web's restaurant form; the app's push statement is `consentWording('push')` from `/consent-wordings` (0.2.0).

## 0.1.0 (W1)

The database is in, so the app can start phase M2. New entry points for the data model; nothing existing was removed or renamed.

- `@tekmadev/abar-shared/db`: generated types for every table, view, function and enum (`Database`, `Tables<'rewards'>`, `TablesInsert`, `TablesUpdate`, `Enums<'order_status'>`), named enum types (`OrderStatus`, `RewardStatus`, `OfferKind`, ...) and `Constants` (enum values at runtime). Use `Database` with `createClient<Database>()`.
- `@tekmadev/abar-shared/schemas` (zod 4.6.7, now a dependency): schemas for every JSON column and API payload.
  - Public data: `RestaurantProfile` and `PublishedMenu` (the output of `get_restaurant_profile(slug)` and `get_published_menu(slug)`, which anyone can call), `RestaurantTheme`, `OpeningHours`, `MenuItemExtras`.
  - Payloads the app sends: `PlaceOrderInput` and `CartLineInput`, `ClaimWelcomeInput`, `UpdateConsentInput`, `UpdateGuestProfileInput` and `Birthday`, `RegisterPushTokenInput`, `SubmitRatingInput`, `MenuChatInput`, `RedeemRewardInput`.
  - Stored documents: `RewardRules`, `VariantSnapshot`, `ModifierSnapshot`, `OrderLineRecord`, `AutomationConfigs`, `RestaurantSettings`, `MenuImportResult`, `OfferInput`.
- `@tekmadev/abar-shared/rules` (also in the root entry): `priceCart`, `priceLine`, `resolveModifiers`, `defaultSelection`, `checkRedeemable`, `effectiveRewardStatus`, `rewardExpiresAt`, `normalizeRewardCode`, `formatRewardCode`, `rewardQrPayload` and `parseRewardQrPayload` (`abar://redeem/<code>`), `canTransition`, `dinerOrderStep`, `isOpenAt`, `localMoment`. Pure functions; the server is the authority and runs the same rules.
- `@tekmadev/abar-shared/constants` (also in the root entry): `TAG_CODES`, `ALLERGEN_CODES`, `DIET_CODES`, `TAG_STATUSES`, `ITEM_BADGES`, `CODE_ALPHABET`, `REWARD_CODE_LENGTH` and limits.
- New copy keys: `tags.*` (19 tag labels), `tagStatus.*` (`Contains {tag}`, `May contain {tag}`, `No {tag}`, `Ask staff about {tag}`), `badges.*`, `cartIssue.*` (one per pricing issue code; `too_few_options` and `too_many_options` are counted), `redeemResult.*`.

**App action (M2):** bump to `@tekmadev/abar-shared@0.1.0` (exact version). Type the Supabase client with `Database` from `/db`. Read the menu and profile with the two public functions and parse them with `PublishedMenu` and `RestaurantProfile` from `/schemas`. Show only the tags in the menu (they are owner-confirmed) and "Ask staff" (`safety.askStaff`) when `allergens_unconfirmed` is true. Show running cart totals with `priceCart` and issue messages from `cartIssue.*`; the server prices the order again. Show reward codes with `formatRewardCode` and encode QR codes with `rewardQrPayload`.

## 0.0.2 (W0)

Copy for the app's design system (M1), plural support, the shared phone helpers (for M2 sign-in), and the opening-soon page on the web.

- `@tekmadev/abar-shared/copy`: new `tPlural(key, count, vars?)` and `createPluralTranslator(locale)`. Counted phrases are `{ one, other }` objects; `tPlural` picks the form for the count and fills `{count}`. The plural rules are written out per locale, so the app does not need `Intl.PluralRules`. New types: `PluralKey`, `PluralForms`, `PluralVars`.
- New copy keys: `quantity.*` (`add`, `addItem`, `increase`, `decrease`, `remove`, `count`), `cart.viewOrder`, `cart.itemCount` (counted), `rating.value`, `rating.rate`, `countdown.daysLeft` and `countdown.hoursLeft` (counted), `countdown.expires`, `countdown.expired`, `code.yours`, `code.tellServer`, `code.copy`, `code.copied`, `qr.label`, `chat.thinking`, `chat.you`, `chat.assistant`, `reward.ready`, `reward.stamps`.
- New subpath `@tekmadev/abar-shared/phone` (also re-exported from the root): `NANP_DIGITS`, `nanpDigits`, `formatNanp`, `isCompleteNanp`, `toE164`, moved from the web app so both apps format numbers as they are typed and build E.164 the same way. Display formatting only; the server still validates numbers.
- Also new: `launch.*` (the web's opening-soon page).
- No breaking changes. Tokens and themes are unchanged.

**App action:** bump to `@tekmadev/abar-shared@0.0.2` (exact version). Use `t('quantity.addItem', { item })` for the add button's accessible name and `tPlural('cart.itemCount', count)` for counted phrases. For the phone field, import from `@tekmadev/abar-shared/phone`.

## 0.0.1 (W0)

First release, so the app can start phase M0.

- `@tekmadev/abar-shared/tokens`: `tokens` (colors, typography, fontFamilies, fontWeights, spacing, space, radius, layout, elevation, motion, defaultTheme), `demoThemes` (the six canvas themes) and CSS helpers for the web.
- `@tekmadev/abar-shared/theme`: WCAG contrast helpers and the `ThemeColors` type.
- `@tekmadev/abar-shared/copy`: English copy skeleton with a type-checked `t(key, vars)`, including `app.tabs.*`, `app.placeholder.body` and `app.permissions.camera` for the app.
- `@tekmadev/abar-shared/features`: `hasFeature(restaurant, feature)`, always `true` in the MVP.
- `@tekmadev/abar-shared/tokens.json`: every token as plain JSON.

**App action:** install `@tekmadev/abar-shared@0.0.1` (exact version) and build the Unistyles theme from `tokens`.
