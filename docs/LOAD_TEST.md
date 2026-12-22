# Load test

How much Abar's database carries, and how to find out again. `scripts/load.mjs` plays one busy evening, then the same at five times the pace, with the calls the site and the app make.

## The evening

- **50 restaurants**, each with 96 dishes, 15 tables and an Orders screen. Behind them a season: 20,000 guests, 60,000 rewards, 100,000 orders.
- **500 people with a menu open**, who look at one again every half minute. 150 of them have an account, so their rewards are read too.
- **2,000 orders an hour.** Each diner who ordered asks for their order and what it gives them every five seconds, those with an account claim it once, and the kitchen moves it step by step, which gives the welcome gifts and the points. The Orders screens load their board on every change, and every half minute.

The database has two cores and 1 GB, like the smallest computer of Supabase's paid plan. Everything is made up and thrown away afterwards.

**It passes** when no call fails on the busy evening and 95 of 100 answer within 400 ms, orders within 600 ms. At five times the pace at most 1 in 100 calls may fail; the times are shown, not judged.

## Running it

- **On GitHub:** Actions, "Load test", "Run workflow", and choose the branch. It also runs on a pull request that changes the test itself. The result is on the run's summary page, with the statements that took the database the most time.
- **On a machine with Docker:** `pnpm exec supabase start && pnpm test:load`, then `supabase stop --no-backup`. `node scripts/load.mjs --short` takes about a minute.

It refuses any address that is not this machine. The hosted project holds real leads and is never tested (OPEN_QUESTIONS 130).

## What it does not show

- The network between Vercel and Supabase, and the pages themselves (Lighthouse measures those).
- Live connections: the Orders screens and group orders each hold one, and Supabase's plan limits how many (GROUP_ORDERING.md).
- Claude: the menu chat and menu import wait for answers from outside.

## Results

2026-12-20, the first time (W10c). 95 of 100 calls answered within:

| Call                                           | Before         | Read rules | Menu and board | At five times the pace |
| ---------------------------------------------- | -------------- | ---------- | -------------- | ---------------------- |
| A guest's rewards, counted (the app)           | 11,156 ms      | 5 ms       | 3 ms           | 668 ms                 |
| A menu (`get_published_menu`)                  | 8,589 ms       | 43 ms      | 23 ms          | 741 ms                 |
| The Orders screen's board (`get_orders_board`) | 8,607 ms       | 58 ms      | 11 ms          | 684 ms                 |
| An order (`place_order`)                       | 9,083 ms       | 17 ms      | 11 ms          | 649 ms                 |
| **Calls that failed**                          | 1,061 of 8,779 | none       | none           | none of 34,479         |
| **The database's two cores, halfway**          | full           | 31% busy   | 11% busy       | full                   |

- **Before**, one query used up the database: the count of a guest's rewards went through every reward there was, running a function on each. Everything else waited for it, and gave up after ten seconds.
- **Read rules** look up who is asking once per query (`20270101090000_faster_reads`).
- **Menu and board:** a menu reads its sizes, options and tags once instead of dish by dish, and the board no longer has Postgres plan the same query for every order. At five times the pace 1 in 10 calls still failed without this.
- **What runs out next** is the menu: nine tenths of the database's time at five times the pace. When evenings get that busy, keep each menu on the web server for a few seconds, or take the next size of database.

2026-12-22, with what an order gives on its page (`get_my_order_perks`, `claim_order_perks`). **It passes:** no call failed on the busy evening, and 95 of 100 answered within 30 ms, the menu the slowest and both new calls within 12 ms. At five times the pace 3 of some 28,000 calls failed, and a typical one took half a second to a second. The two new calls were about 1% of the database's time there; the menu, which did not change, was again most of it (86%), and slower than the first time already on the busy evening (30 ms, not 23), so that machine was slower too.

**The machine matters at five times the pace.** Later that day the same code failed there on one of GitHub's machines (646 of 21,944 calls) and passed on the next (none of 34,449). A menu took 28 ms on the first and 19 ms on the second, already on the busy evening, which held on both. So when only the faster pace fails, compare that number with the runs above and run it once more before looking for a cause in the change. The way out is above, under "What runs out next".
