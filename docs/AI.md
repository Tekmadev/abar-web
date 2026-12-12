# AI features

Started in W2. For each AI feature (logo to theme, menu import, diner menu chat): the model, prompts, structured output schemas, limits, costs, refusal handling and evals.

Rules that already apply:

- The Claude API is called only from server code (Edge Functions, or Next.js server code for owner-only tools). The API key lives in server secrets.
- Read the current Anthropic documentation before writing SDK code; do not guess method names.
- Allergen information reaches diners only when the owner has confirmed it. Otherwise the answer is "Ask staff".
