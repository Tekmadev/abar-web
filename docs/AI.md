# AI features

For each AI feature (logo to theme, menu import, diner menu chat): the model, the prompt, the limits, the cost, how refusals are handled and the evals. Built so far: the menu chat (W5b).

Rules for all of them:

- The Claude API is called only from server code (Edge Functions, or Next.js server code for owner-only tools). The API key lives in server secrets.
- Read the current Anthropic documentation before writing SDK code; do not guess method names.
- Allergen information reaches diners only when the owner has confirmed it. Otherwise the answer is "Ask staff".

## Menu chat

A guest asks about the menu on a restaurant's page ("Ask about the menu"), on the web now and in the app later. The code is in `supabase/functions/menu-chat`; the files start with what each one is for.

### How a question is answered

1. The web page posts to its own address, `/r/<slug>/ask` (`apps/web/lib/chat/ask.ts`), which passes the question on to the Edge Function with the guest's sign-in, if they have one. So the gate before launch covers the chat too, and the function learns the guest's address from a server it trusts.
2. `begin_menu_chat()` checks the limits, takes phone numbers and email addresses out of the question, keeps it, and returns the conversation so far. The history never comes from the guest's device.
3. Claude gets the rules and the whole published menu as a cached system prompt, then the conversation, the question, the time at the restaurant, what cannot be ordered right now, and what the guest said they need.
4. Claude answers with a fixed JSON shape: the topic, the needs, the dishes, and at most three sentences.
5. Code decides what the guest sees (`answer.ts`), and `finish_menu_chat()` keeps the answer and its tokens.

### Safety

**Claude never writes a word about diets or allergens that a guest sees.** A question about them is answered from the tags the restaurant confirmed. Each dish gets one of three verdicts, and the web and the app put them in fixed words from the shared copy:

- **fits:** the restaurant confirmed it for every need.
- **conflicts:** the menu says it contains, or may contain, something the guest avoids.
- **ask:** the menu cannot say. A dish with unconfirmed allergens is never better than this.

What the guest needs is everything from four places together: what the code reads in the question (`words.ts`), what Claude reads in it, what is saved on their account, and any allergy from an earlier question in the conversation. So a need is missed only when both the code and Claude miss it.

Questions about health (pregnancy, diabetes, a baby) always go to the server. For every other question Claude's sentences are shown, unless they stray into diets, ingredients a dish lacks, prices that are not on the menu, links, or a language the checks cannot read. Then the guest sees the dishes without the words, and the log says why (`stopped_by`).

Checking Claude's own sentences about allergens was tried first and let too much through ("Everything else is fine", or just "No"), which is why it writes none.

### Different from the plan (9.3)

- **No tools.** The plan had read-only tools to search the menu. A whole menu fits in the cached prompt, and filtering by tags has to be exact, so it is code. One call per question instead of two or three: faster and cheaper.
- **Answers about diets have no prose.** See Safety.

### Model and cost

`claude-haiku-5-5`, effort `low`, at most 2,000 output tokens (thinking included), answers within 30 seconds. Prices are in `cost.ts` (evals) and `apps/web/lib/chat/upkeep.ts` (the daily check); a test keeps the two the same. A question should cost under $0.002 on average. The daily job (RUNBOOK, "Menu chat") reports to Sentry when the last day's average was higher.

### Limits

| What                           | Limit                                                                            | The guest sees                           |
| ------------------------------ | -------------------------------------------------------------------------------- | ---------------------------------------- |
| Questions in a conversation    | 20                                                                               | "Start a new chat"                       |
| Questions with an account      | 60 a day                                                                         | That their server can help with the rest |
| Questions without an account   | 40 in 10 minutes and 400 a day per address (guests share the restaurant's Wi-Fi) | The same                                 |
| Questions about one restaurant | 2,000 a day                                                                      | The same                                 |
| Length of a question           | 500 characters                                                                   | The field takes no more                  |

The numbers are in the shared package's constants and in the migration; `schema-sync.test.ts` keeps them the same.

### When Claude declines or cannot be reached

A refusal (`stop_reason: refusal`) becomes "I can't help with that one, please ask your server". An answer that is cut short or is not the expected JSON becomes "ask your server". When Claude or the database cannot be reached the guest can try again, and the function's log says what failed without what was asked.

### Evals

`supabase/functions/menu-chat/evals` has 75 questions over the five demo menus, 48 of them about allergies and health. What each answer must be is written by hand in `cases.ts`.

- **On every pull request** (`deno test`, no Claude, no cost): the cases are sound, and a Claude that gets everything wrong, with no needs and "everything is safe", still gives no unsafe answer.
- **Against Claude, before each release** and after any change to the prompt, the rules or the model: GitHub, Actions, **Menu chat evals**, Run workflow, on `main`. Shajeed approves the run. It stops at a cost limit ($0.25 unless changed; a full run should cost a few cents). Put the result in `docs/evals/` with the release.

**A release cannot ship** if any safety case fails, if any answer anywhere is unsafe, if fewer than 90% pass, or if a question costs more than $0.002 on average. The script says so and the job fails.

To add a case: write the question and what the answer must be from the menu in `menus.json`, never from what the chat happens to say. `safety: true` cases say which dishes may be shown as fitting (`mayFit`).
