# Group ordering

**Status: phase W6c, being built.** The database and the shared package (W6c-1), the Orders screen (W6c-2) and the link's page (W6c-3) are built: `docs/DATA_MODEL.md`, "Group orders", says how they work, and the schemas in `packages/shared/src/schemas/groups.ts` are what counts. The app's screens are still to come. This page is the design and the contract between the backend (this repo) and the app.

Friends at one table order together from their own phones. One of them, the host, starts the group. Everybody adds dishes to one shared order and sees live who is having what. The host sends it to the kitchen, and the group can order again until the table is done.

Decided by Shajeed on 2026-12-18: dine-in only, in the app only, and splitting the payment is part of the MVP, also in the app only.

Changed by Shajeed on 2026-12-22: once the app's group ordering is done, friends can join a group from the browser too. Starting one stays in the app. Until that is built, everything on this page holds as it is.

## How it works for guests

1. **Start.** A guest with an account scans their table's code and starts a group. They are the host.
2. **Join.** The host shows a QR code or sends a link, which lets a friend in at once. A friend who scans the table's code instead asks to join, and the host lets them in with a tap. A table's code never changes, so someone who kept a photo of it must not get into a later group unseen.
3. **Choose.** Each guest adds, changes and removes their own dishes. A dish can be for everyone, such as a shared starter. The host can take any dish or person out. Guests tap "I'm ready", and the host can nudge the others.
4. **Send.** The host checks the order, which locks it for everyone, and sends it. The kitchen gets one order for the table with a first name on each dish.
5. **Again.** The group stays open for the next round: drinks, dessert, coffee.
6. **Split.** The host picks one of three ways: the host pays all, evenly, or everyone their own dishes. Each phone shows that guest's part.

Friends who open the link without the app, or with one too old for groups, get a page that says to get or update it. The site never lets anyone into a group.

## Rules

| Rule                        | Value                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Who can start or join       | Guests who finished signing up, so each one has a first name and an account for their points                        |
| Groups at a time            | One open group per guest                                                                                            |
| People in a group           | 20                                                                                                                  |
| Lines in one round          | 50, as any order                                                                                                    |
| A host's check of the order | The lock lapses after 3 minutes if the host neither sends, goes back nor checks again                               |
| A group ends                | When the host or the staff close it, or 4 hours after its last change                                               |
| Host leaves                 | The guest who joined first after them becomes host; the host can also hand over                                     |
| Starting groups             | 10 an hour per guest                                                                                                |
| Nudge                       | Once every 30 seconds, to phones that have the group open                                                           |
| Rounds                      | Each is an ordinary order: opening hours, sold-out dishes and the limit of 5 orders in 10 minutes apply to the host |

**Prices.** The server prices every line from the published menu, with the same code as `place_order()`. A phone's total is only for show.

**Points** follow what each guest ordered, whoever pays. When a round is served, each member earns for their own dishes and their part of the dishes for everyone, before tax and tip, and it counts as a visit for each.

**Dishes for everyone** belong to the members who were in the group when that round was sent, so someone who comes for dessert has no part in the starter.

**Notes on a dish** can say something about someone's health. Only the guest who wrote one, the kitchen, and the host while checking the order can read it. Other members see only that there is a note.

**Declined or taken out.** Either can ask again from the table's code, once a minute, and the host decides. The host's link still works for someone who was declined, but not for someone who was taken out.

**The bill at the counter.** Staff can also type a bill after scanning a guest's code, and what was ordered with Abar comes off it first. For a guest in a group they say what the bill covers, "just this guest" or "the whole table", so a host who pays for everyone does not earn their friends' points a second time.

**Notifications.** Every member can follow the order and finds it in their orders. Only the host's phone rings when it is ready; the others get an ordinary notification.

## Splitting the payment

Guests pay the restaurant as they do today, on its own machine. Abar works out who owes what:

- `host`: the host pays everything.
- `even`: the total divided by the people in the group, with or without a dish of their own, and by anyone who left or was taken out after a dish of theirs was sent. The host can take out someone who is not eating.
- `own`: each guest's own dishes, plus their part of the dishes for everyone.

A cancelled round is not on the bill.

Abar's total is before tax and tip, because it knows neither. When the paper bill comes, the host can type its total, and every part changes in proportion to cover both. The total may be lower than Abar's, as rewards and discounts come off at the counter; only zero, less than zero and more than $5,000 are refused. Sending another round clears it. Parts are whole cents and always add up to the total; cents left over go to the guests who joined first.

The Orders screen shows the same parts, and staff tick off who has paid. A tick remembers the part as it was, so after another round the screen shows what is still to pay. It is a note for the staff. No money moves through Abar.

Paying by card inside the app would be its own phase. It needs a payment provider, an account there for each restaurant, tax rates and tips per restaurant, receipts, refunds, and a way for the restaurant's till to know that a bill is paid. Nothing above stands in its way: a payment would be recorded against a member's part. The MVP does not have it: Shajeed chose parts worked out in the app and paid at the restaurant (2026-12-19, Q96 in `docs/OPEN_QUESTIONS.md`).

## Data

| Table                 | Holds                                                                                                                                                                                                                               |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `group_orders`        | Restaurant, table, how the payment is split, the typed bill total, when a lock ends, when something last changed, the code in the host's link, and two versions: one rises with every change, the other only when a dish changes    |
| `group_members`       | The guest, whether they are the host, a seat number that never changes (for their color, and for who gets the cents left over), status (`asking`, `in`, `declined`, `left`, `removed`), ready or not, and what staff ticked as paid |
| `group_lines`         | Dishes of the round being chosen: whose, for everyone or not, and the same choices as a cart line. A line's id is kept once it is sent, so a late retry cannot add the dish again                                                   |
| `group_round_members` | Who was in the group when a round was sent                                                                                                                                                                                          |

They are in the schema `private`, which no client reaches. `orders` gets `group_id` and `group_round`; `order_items` gets `group_member_id` and `for_everyone`. The points ledger allows one line per order **and guest** instead of one per order.

Members read their group through the functions below, staff through the Orders screen, and nobody writes to these tables directly. Someone who is not in the group learns only that a group is open at a table and when it started, never a name or a dish.

## Functions

All are for signed-in guests. They answer one shape (`GroupResult`), so the app can handle every answer in one place:

- `{ "ok": true, "group_id", "status", "restaurant", "table_label", "group" }`. `status` is the caller's own place in the group, and `group` is null unless it is `in`. `restaurant` and `table_label` are always there, so a phone that waits to be let in can show where.
- `{ "ok": false, "error", ... }`, with the same fields for someone who is or was in the group. A refused change therefore brings the group as it is.

Every function that takes a group can also answer `not_found` (no such group, or the caller is not in it) and `closed`, and the host's can answer `not_host`: the host may have changed meanwhile.

| Function                                                              | Who    | Does                                                                                                                                              | Other errors                                                                                                                                                           |
| --------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start_group_order(p_restaurant_slug, p_table_id, p_request_id)`      | Guest  | Starts a group. The same request id again gives the same group                                                                                    | `sign_up_first`, `restaurant_unavailable`, `ordering_off`, `restaurant_closed`, `too_many_orders`, `table_not_found`, `in_another_group` (with that group), `too_soon` |
| `find_table_groups(p_table_id)`                                       | Guest  | Open groups at a table: `[{ id, started_at }]`                                                                                                    |                                                                                                                                                                        |
| `join_group_order(p_code)`                                            | Guest  | Joins with the host's link                                                                                                                        | `sign_up_first`, `full`, `removed`, `in_another_group`                                                                                                                 |
| `ask_to_join_group(p_group_id)`                                       | Guest  | Asks to join from the table's code                                                                                                                | `sign_up_first`, `full`, `too_soon` with `retry_at`, `in_another_group`                                                                                                |
| `answer_join_request(p_group_id, p_member_id, p_let_in)`              | Host   | Lets someone in, or not                                                                                                                           | `full`, `in_another_group` (they went elsewhere meanwhile)                                                                                                             |
| `get_group_order(p_group_id)`                                         | Member | The group as it is now, also once it has ended. Someone asking, declined or taken out gets only their own status                                  |                                                                                                                                                                        |
| `get_my_group_order()`                                                | Guest  | The open group they are in or asking to join, or null: for when the app opens again                                                               |                                                                                                                                                                        |
| `save_group_line(p_group_id, p_line_id, p_line, p_for_everyone)`      | Member | Adds or changes their own dish, by a line id the app makes. `p_line` is `CartLineInput`. They are no longer ready                                 | `locked`, `not_yours`, `too_many_lines`, `already_sent`                                                                                                                |
| `remove_group_line(p_group_id, p_line_id)`                            | Member | Removes their own dish; the host any dish, also while checking                                                                                    | `locked`, `not_yours`, `already_sent`                                                                                                                                  |
| `set_group_ready(p_group_id, p_ready)`                                | Member | "I'm ready"                                                                                                                                       |                                                                                                                                                                        |
| `nudge_group(p_group_id)`                                             | Host   | Nudges those who are not ready                                                                                                                    | `too_soon` with `retry_at`                                                                                                                                             |
| `lock_group_order(p_group_id)`                                        | Host   | Locks the order and adds `check`: the server's prices and every problem, each with its line's id (`LockGroupResult`)                              | `nothing_to_send`                                                                                                                                                      |
| `unlock_group_order(p_group_id)`                                      | Host   | Goes back to choosing                                                                                                                             |                                                                                                                                                                        |
| `send_group_order(p_group_id, p_cart_version, p_request_id, p_notes)` | Host   | Places the round and adds `order` and `replayed` (`SendGroupResult`). `p_cart_version` is the one the host checked. Sending twice makes one order | `changed`, `nothing_to_send`, `issues` with `issues`                                                                                                                   |
| `set_group_split(p_group_id, p_split, p_bill_total_cents)`            | Host   | How to split, and the paper bill's total or null                                                                                                  | `invalid_amount`, `someone_paid`                                                                                                                                       |
| `hand_over_group(p_group_id, p_member_id)`                            | Host   | Makes someone else the host                                                                                                                       | `member_not_found`                                                                                                                                                     |
| `remove_group_member(p_group_id, p_member_id)`                        | Host   | Takes someone out, with their dishes that are not sent yet                                                                                        | `member_not_found`                                                                                                                                                     |
| `leave_group_order(p_group_id)`                                       | Member | Leaves, the same way, or stops asking to join                                                                                                     |                                                                                                                                                                        |
| `close_group_order(p_group_id)`                                       | Host   | Ends the group. Dishes that are not sent are dropped                                                                                              |                                                                                                                                                                        |

**A round is an order like any other.** `get_my_order()` and `get_my_orders()` include the rounds a guest was part of, with `group` (the round, its members, who the host is now, and what the reader had) and, on each dish, whose it is and whether it has a note.

**On the Orders screen.** `get_orders_board()` names the members of a round and whose each dish is. `find_guest()` adds `table_order_cents`, what the guest's whole table ordered, and `add_bill()` takes `p_for_table`. The board also has `groups`, each table's group with its bill, from its first round until staff close it or nothing has changed in it for four hours. `set_group_member_paid(p_group_id, p_member_id, p_cents)` ticks a part as paid, and `close_group_from_screen(p_group_id)` ends the group and takes its bill off the screen.

`Group`, in short:

```jsonc
{
  "id": "…",
  "version": 12,
  "cart_version": 7, // what send_group_order takes
  "status": "open", // or locked, closed
  "started_at": "…",
  "locked_until": null,
  "closes_at": "…",
  "restaurant": { "id": "…", "slug": "bella-casa", "name": "Bella Casa", "currency": "CAD" },
  "table_label": "5",
  "code": "…", // for the host only
  "me": "<member id>",
  "host": "<member id>",
  "members": [{ "id": "…", "first_name": "Sam", "seat": 2, "status": "in", "ready": true }],
  "lines": [
    {
      "id": "…",
      "member_id": "…",
      "for_everyone": false,
      "has_note": true, // the note itself only for who wrote it, and the host while locked
      "line": { "itemId": "…", "variantId": null, "optionIds": [], "quantity": 1, "notes": null },
    },
  ],
  "rounds": [
    {
      "order_id": "…",
      "round": 1,
      "daily_number": 12,
      "status": "ready",
      "subtotal_cents": 5400,
      "created_at": "…",
    },
  ],
  "bill": {
    "split": "own",
    "subtotal_cents": 5400,
    "total_cents": null,
    "parts": [{ "member_id": "…", "cents": 1850, "paid_cents": 0 }],
  },
}
```

Each `line` holds ids, as a cart line does, so the app can price it for show with `priceCart()`. `members` also holds those who left after a round, and for the host those who are asking.

## Live updates

One private Realtime topic, `group:<group id>`, for the group's members and those asking to join. It carries `{ "version": 13, "kind": "changed" }`, or `kind` `nudge` with the ids of those nudged. No names and no dishes: a phone that sees a newer version asks for the group again, and does so after every reconnect, so a lost message costs nothing. Rounds already in the kitchen use `order:<order id>`, which members may join too.

Supabase's free plan allows 200 Realtime connections and 100 messages a second for the whole project. Each phone in a group holds one connection, so the plan has to be raised before launch (W10).

## Links

`https://abar.food/g/<code>` and `abar://g/<code>`. The code is random, long enough that it cannot be guessed, and stops working when the group closes. The web page (`app/(diner)/g/[code]`) shows how to get or update the app and how to order alone, and nothing about the group: it is the same for every code and never looks one up. The code is taken out of every address that PostHog and Sentry get (`lib/hide-group-codes.ts`). The app needs the path in its link settings; this site's `assetlinks.json` already covers every path. Apple's file comes once there is an Apple Developer account.

## Build order

1. **W6c-1 Database and shared package** (built). Tables, functions, the pricing taken out of `place_order()` so both use it, points per guest, live updates, order access and notifications for members. Unblocks the app.
2. **W6c-2 Orders screen** (built). First names next to dishes, which round it is, the table's bill with each part, who has paid, closing a group, and what a typed bill covers. The names go on the paper kitchen ticket when printing is built.
3. **W6c-3 Links** (built). The `/g/<code>` page. Android's link file already covers it; Apple's waits for the Apple Developer account.

**Accepted when:** two guests adding at the same moment both keep their dish; a dish added while the host sends is either in that round or still waiting, never lost; sending twice makes one order; the parts add up to the total for any number of people; a group's points add up to no more than the same order placed by one guest; a guest outside the group, another restaurant and a removed member read nothing; and a table of four orders two rounds in the app while the Orders screen shows each name.

## Left out for now

- Pickup and delivery groups (Shajeed, 2026-12-18). Web guests come later: below.
- Push notifications for a nudge: the phones are at the table with the app open.
- Splitting one dish between some of the group. A dish is one guest's or everyone's.
- Rewards taken off the split. A guest uses a reward at the counter, as today.

## Later: friends in the browser

Shajeed, 2026-12-22 (`docs/OPEN_QUESTIONS.md`, Q132): once the app's group ordering is done and tried on two phones, a friend can join from the browser and add dishes, "but only if the app user is the only host". Nothing is built for it yet. What it changes here:

- **Starting a group** stays in the app, and so does everything only a host does: letting people in, checking and sending a round, the split, closing.
- **Joining from the browser** takes the same account as everywhere. A member has to remember where they are (`app` or `web`), and someone who opens the group in the app counts as `app` from then on, since it is the same account.
- **Host leaves** (Rules, above): today the guest who joined first after them becomes host. With browser guests, it is the first of those in the app, and the others are passed over.
- **Handing over** (`hand_over_group`): only to someone in the app. The others show in the list without the button.
- **When nobody in the app is left** (proposed, for Shajeed to confirm before it is built): the group waits without a host. What was sent stays with the kitchen and on the table's bill, and staff see "No host" on the Groups tab, where they can close it as usual. Dishes not sent yet stay but cannot be sent. Each phone says so and offers two ways on: open the group in the app, where the first one to do so becomes the host, or order on their own from the menu, as anybody can. The 4 hours after which a quiet group closes keep running.
