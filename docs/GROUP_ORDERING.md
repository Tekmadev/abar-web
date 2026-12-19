# Group ordering

**Status: planned, phase W6c. Nothing here is built yet.** This page is the design and the contract between the backend (this repo) and the app. When a part is built, `docs/DATA_MODEL.md` describes it as it is and this page keeps only what is still to come.

Friends at one table order together from their own phones. One of them, the host, starts the group. Everybody adds dishes to one shared order and sees live who is having what. The host sends it to the kitchen, and the group can order again until the table is done.

Decided by Shajeed on 2026-12-18: dine-in only, in the app only, and splitting the payment is part of the MVP, also in the app only.

## How it works for guests

1. **Start.** A guest with an account scans their table's code and starts a group. They are the host.
2. **Join.** The host shows a QR code or sends a link, which lets a friend in at once. A friend who scans the table's code instead asks to join, and the host lets them in with a tap. A table's code never changes, so someone who kept a photo of it must not get into a later group unseen.
3. **Choose.** Each guest adds, changes and removes their own dishes. A dish can be for everyone, such as a shared starter. The host can take any dish or person out. Guests tap "I'm ready", and the host can nudge the others.
4. **Send.** The host checks the order, which locks it for everyone, and sends it. The kitchen gets one order for the table with a first name on each dish.
5. **Again.** The group stays open for the next round: drinks, dessert, coffee.
6. **Split.** The host picks one of three ways: the host pays all, evenly, or everyone their own dishes. Each phone shows that guest's part.

Friends without the app who open the link get a page that says where to get it. The site never lets anyone into a group.

## Rules

| Rule                        | Value                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Who can start or join       | Guests who finished signing up, so each one has a first name and an account for their points                        |
| Groups at a time            | One open group per guest                                                                                            |
| People in a group           | 20                                                                                                                  |
| Lines in one round          | 50, as any order                                                                                                    |
| A host's check of the order | The lock lapses after 3 minutes if the host neither sends nor goes back                                             |
| A group ends                | When the host or the staff close it, or 4 hours after its last change                                               |
| Host leaves                 | The guest who joined first after them becomes host; the host can also hand over                                     |
| Nudge                       | Once every 30 seconds, to phones that have the group open                                                           |
| Rounds                      | Each is an ordinary order: opening hours, sold-out dishes and the limit of 5 orders in 10 minutes apply to the host |

**Prices.** The server prices every line from the published menu, with the same code as `place_order()`. A phone's total is only for show.

**Points** follow what each guest ordered, whoever pays. When a round is served, each member earns for their own dishes and their part of the dishes for everyone, before tax and tip, and it counts as a visit for each.

**The bill at the counter.** Staff can also type a bill after scanning a guest's code, and what was ordered with Abar comes off it first. For a guest in a group they say what the bill covers, "just this guest" or "the whole table", so a host who pays for everyone does not earn their friends' points a second time.

**Notifications.** Every member can follow the order and finds it in their orders. Only the host's phone rings when it is ready; the others get an ordinary notification.

## Splitting the payment

Guests pay the restaurant as they do today, on its own machine. Abar works out who owes what:

- `host`: the host pays everything.
- `even`: the total divided by the people in the group.
- `own`: each guest's own dishes, plus an equal part of the dishes for everyone.

Abar's total is before tax and tip, because it knows neither. When the paper bill comes, the host can type its total, and every part grows in proportion to cover both. Parts are whole cents and always add up to the total; cents left over go to the guests who joined first.

The Orders screen shows the same parts, and staff tick off who has paid. The tick is a note for the staff. No money moves through Abar.

Paying by card inside the app would be its own phase. It needs a payment provider, an account there for each restaurant, tax rates and tips per restaurant, receipts, refunds, and a way for the restaurant's till to know that a bill is paid. Nothing above stands in its way: a payment would be recorded against a member's part. Which of the two the MVP gets is Q96 in `docs/OPEN_QUESTIONS.md`.

## Data

| Table           | Holds                                                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `group_orders`  | Restaurant, table, host, status (`open`, `locked`, `closed`), how the payment is split, the typed bill total, a version that rises with every change, and the code in the host's link |
| `group_members` | The guest, their first name as the group sees it, a color number for their avatar, status (`asking`, `in`, `left`, `removed`), ready or not, and when staff ticked them as paid       |
| `group_lines`   | Dishes not sent yet: whose, for everyone or not, and the same choices as a cart line                                                                                                  |

`orders` gets `group_id`; `order_items` gets `group_member_id` and `for_everyone`. The points ledger allows one line per order **and guest** instead of one per order.

Row level security stays default deny. Members read their group through the functions below, staff through the Orders screen, and nobody writes to these tables directly. Someone who is not in the group learns only that a group is open at a table and when it started, never a name or a dish.

## Functions

All are for signed-in guests and answer `{ "ok": true, "group": Group }` or `{ "ok": false, "error": "..." }`, unless it says otherwise. Every one can also answer `not_found` (no such group for this guest) and `closed`. Names may still change while W6c-1 is built; the shared package's schemas are what counts.

| Function                                                         | Who    | Does                                                                                                                           | Other errors                                                                                                          |
| ---------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `start_group_order(p_restaurant_slug, p_table_id, p_request_id)` | Guest  | Starts a group. The same request id again gives the same group                                                                 | `sign_up_first`, `restaurant_unavailable`, `ordering_off`, `restaurant_closed`, `table_not_found`, `in_another_group` |
| `find_table_groups(p_table_id)`                                  | Guest  | Open groups at a table: `[{ id, started_at }]`                                                                                 |                                                                                                                       |
| `join_group_order(p_code)`                                       | Guest  | Joins with the host's link                                                                                                     | `sign_up_first`, `full`, `removed`, `in_another_group`                                                                |
| `ask_to_join_group(p_group_id)`                                  | Guest  | Asks to join from the table's code                                                                                             | as above                                                                                                              |
| `answer_join_request(p_group_id, p_member_id, p_let_in)`         | Host   | Lets someone in, or not                                                                                                        | `full`                                                                                                                |
| `get_group_order(p_group_id)`                                    | Member | The group as it is now. Someone still asking gets only their own status                                                        |                                                                                                                       |
| `get_my_group_order()`                                           | Guest  | Their open group, or null: for when the app opens again                                                                        |                                                                                                                       |
| `save_group_line(p_group_id, p_line)`                            | Member | Adds or changes their own line, by a line id the app makes                                                                     | `locked`, `not_yours`, `too_many_lines`                                                                               |
| `remove_group_line(p_group_id, p_line_id)`                       | Member | Removes their own line; the host any line                                                                                      | `locked`, `not_yours`                                                                                                 |
| `set_group_ready(p_group_id, p_ready)`                           | Member | "I'm ready"                                                                                                                    |                                                                                                                       |
| `nudge_group(p_group_id)`                                        | Host   | Nudges those who are not ready                                                                                                 | `too_soon`                                                                                                            |
| `lock_group_order(p_group_id, p_version)`                        | Host   | Locks the order and answers with the server's prices and every problem with a line                                             | `changed` with the group, `nothing_to_send`                                                                           |
| `unlock_group_order(p_group_id)`                                 | Host   | Goes back to choosing                                                                                                          |                                                                                                                       |
| `send_group_order(p_group_id, p_version, p_notes, p_request_id)` | Host   | Places the round: `{ ok, order, group }`, or `issues` as `place_order()` with a line id on each. Sending twice makes one order | `changed`                                                                                                             |
| `set_group_split(p_group_id, p_split, p_bill_total_cents)`       | Host   | How to split, and the paper bill's total or null                                                                               | `invalid_amount`, `someone_paid`                                                                                      |
| `hand_over_group(p_group_id, p_member_id)`                       | Host   | Makes someone else the host                                                                                                    |                                                                                                                       |
| `remove_group_member(p_group_id, p_member_id)`                   | Host   | Takes someone out, with their dishes that are not sent yet                                                                     |                                                                                                                       |
| `leave_group_order(p_group_id)`                                  | Member | Leaves, the same way                                                                                                           |                                                                                                                       |
| `close_group_order(p_group_id)`                                  | Host   | Ends the group                                                                                                                 |                                                                                                                       |

On the Orders screen: `set_group_member_paid(p_group_id, p_member_id, p_paid)` and `close_group_from_screen(p_group_id)`. `get_orders_board()`, `find_guest()` and `add_bill()` learn about groups.

`Group`, in short:

```jsonc
{
  "id": "…",
  "version": 12,
  "status": "open",
  "restaurant": { "slug": "bella-casa", "name": "Bella Casa", "currency": "CAD" },
  "table_label": "5",
  "code": "…", // for the host only
  "me": "<member id>",
  "host": "<member id>",
  "members": [
    { "id": "…", "first_name": "Sam", "color": 2, "status": "in", "ready": true, "paid": false },
  ],
  "lines": [
    {
      "id": "…",
      "member_id": "…",
      "for_everyone": false,
      "itemId": "…",
      "variantId": null,
      "optionIds": [],
      "quantity": 1,
      "notes": null,
    },
  ],
  "rounds": [{ "order_id": "…", "daily_number": 12, "status": "ready", "subtotal_cents": 5400 }],
  "bill": {
    "split": "own",
    "subtotal_cents": 5400,
    "total_cents": null,
    "parts": [{ "member_id": "…", "cents": 1850 }],
  },
}
```

`lines` hold ids, as a cart does, and the app prices them for show with `priceCart()`.

## Live updates

One private Realtime topic, `group:<group id>`, for the group's members and those asking to join. It carries `{ "version": 13, "kind": "changed" }`, or `kind` `nudge` with the ids of those nudged. No names and no dishes: a phone that sees a newer version asks for the group again, and does so after every reconnect, so a lost message costs nothing. Rounds already in the kitchen use `order:<order id>`, which members may join too.

Supabase's free plan allows 200 Realtime connections and 100 messages a second for the whole project. Each phone in a group holds one connection, so the plan has to be raised before launch (W10).

## Links

`https://abar.food/g/<code>` and `abar://g/<code>`. The code is random, long enough that it cannot be guessed, and stops working when the group closes. The web page shows where to get the app and nothing about the group. The app needs the path in its link settings and this site's `assetlinks.json`, and Apple's file once there is an Apple Developer account.

## Build order

1. **W6c-1 Database and shared package.** Tables, functions, the pricing taken out of `place_order()` so both use it, points per guest, live updates, order access and notifications for members. Unblocks the app.
2. **W6c-2 Orders screen.** First names next to dishes, on the kitchen ticket too, which round it is, the table's bill with each part, who has paid, closing a group, and what a typed bill covers.
3. **W6c-3 Links.** The `/g/<code>` page and the app link files.

**Accepted when:** two guests adding at the same moment both keep their dish; a dish added while the host sends is either in that round or still waiting, never lost; sending twice makes one order; the parts add up to the total for any number of people; a group's points add up to no more than the same order placed by one guest; a guest outside the group, another restaurant and a removed member read nothing; and a table of four orders two rounds in the app while the Orders screen shows each name.

## Left out for now

- Pickup and delivery groups, and web guests (Shajeed, 2026-12-18).
- Push notifications for a nudge: the phones are at the table with the app open.
- Splitting one dish between some of the group. A dish is one guest's or everyone's.
- Rewards taken off the split. A guest uses a reward at the counter, as today.
