# CoachApp Crew

CoachApp Crew is a full-stack fitness coach that combines weekly workout tracking with a multi-agent meal-planning crew. A meal is drafted, reviewed by nutrition, safety, and budget critics, revised for up to three rounds, and only then shown for approval. Every handoff and critique is recorded so the result is explainable.

## What it does

- **Meal crew:** Chef drafts a 7-day plan, then Nutrition, Safety, and Budget critics review it in parallel. With an LLM key the critics are LLM agents; without one they fall back to deterministic reviews. The Orchestrator revises and re-checks until all critics pass or the round limit is reached.
- **Training crew:** Analyst reads recent workout history, Planner proposes conservative changes, and a Safety Critic clamps excessive jumps and requires a lighter week when pain is reported.
- **Approval and audit:** Users approve, reject, or edit a proposed meal plan. The crew page replays the full trace.
- **Tools do the math:** Calories, protein, grocery cost, trends, and allergen/diet checks are deterministic code. LLM critics explain and flag, but allergen and diet safety is always decided by the rule-based tools.
- **Offline first:** Without LLM keys the app uses a deterministic offline crew, so the full workflow still runs.
- **Live provider failover:** When keys exist, the app tries providers in `LLM_PROVIDER_ORDER`, falling back on quota, timeout, or auth errors.

## Stack

- Next.js 16 App Router, React 19, TypeScript, Tailwind 4
- PostgreSQL with Drizzle ORM (Neon-compatible)
- Anthropic, OpenAI, and Gemini SDKs behind a common provider adapter
- Custom PBKDF2-SHA256 auth with database-backed sessions
- Vitest for unit and crew tests

## Local setup

Requirements: Node.js 24+, npm 11+, and a PostgreSQL database.

```bash
npm install
cp .env.example .env.local
```

Set `DATABASE_URL` in `.env.local`, then apply the schema and start the app:

```bash
npm run db:migrate
npm run dev
```

Open `http://localhost:3000`, register an account, and build a plan from **Meals**. Reference foods and templates are seeded automatically on first use; `npm run db:seed` can also seed them explicitly.

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `DAILY_RUN_LIMIT` | No | Agent runs per user per day, default `30` |
| `MEAL_MAX_DURATION_MS` | No | Live meal-crew time cap per generation, default `45000` |
| `MEAL_MAX_COST_USD` | No | Live meal-crew cost cap per generation, default `0.15` |
| `LLM_PROVIDER_ORDER` | No | Failover order, default `anthropic,openai,gemini` |
| `ANTHROPIC_API_KEY` | No | Enables Anthropic |
| `OPENAI_API_KEY` | No | Enables OpenAI |
| `GEMINI_API_KEY` | No | Enables Gemini |
| `<PROVIDER>_CHEF_MODEL` | No | Chef model override |
| `<PROVIDER>_CRITIC_MODEL` | No | Critic model override |

No LLM keys are required for local development or tests.

## Scripts

```bash
npm run dev         # start the app
npm run build       # production build
npm run start       # serve the production build
npm run lint        # ESLint
npm run typecheck   # TypeScript
npm test            # Vitest
npm run test:watch  # Vitest watch mode
npm run db:generate # generate a migration after schema edits
npm run db:migrate  # apply migrations
npm run db:push     # push schema directly (development)
npm run db:seed     # seed foods and meal templates
npm run harness     # run 30 deterministic benchmark scenarios
npm run harness:live # same scenarios with live LLMs when keys exist
```

## Benchmark harness

`npm run harness` runs 30 seeded scenarios covering allergens, diets, tight budgets, calorie cuts/bulks, and impossible constraints. It compares the first Chef draft (single-prompt baseline) with the full critic/revise crew.

Current offline result:

| Metric | Baseline | Crew |
| --- | --- | --- |
| Allergen/diet violations shown | 24 | **0** |
| Average calorie error | 2.8% | **1.5%** |
| Budget compliance | 25/30 | 28/29 shown plans |
| Converged | — | 80% |
| Withheld for safety | — | 1 |

The harness exits non-zero if any unsafe plan is shown. Offline runs are deterministic and cost $0; `--live` uses configured providers.

## Deploy to GitHub and Vercel

1. Create a GitHub repository and push this project.
2. Create a Neon Postgres database and copy its pooled connection string.
3. In Vercel, import the GitHub repository. The framework preset is Next.js; keep the default build command `npm run build`.
4. Add `DATABASE_URL` in Vercel project settings. Add any LLM keys you want enabled. `DAILY_RUN_LIMIT` and `LLM_PROVIDER_ORDER` are optional.
5. Apply the migration to the production database from your machine:
   ```bash
   npx drizzle-kit migrate
   ```
   with the production `DATABASE_URL` loaded in your shell.
6. Deploy, open the app, register, and generate a plan.

The meal generation route sets `maxDuration = 60` for Vercel. Internal guards stop live runs at 45 seconds or $0.15 estimated cost, whichever comes first.

## Safety and cost model

- Allergen and diet checks are rule-based and run on the final plan. A plan with a safety failure is withheld rather than displayed.
- Each user gets 30 agent runs per day by default. Runs count whether they pass, are flagged, or are withheld.
- Live LLM calls (Chef plus the three LLM critics) are capped at three critique rounds and a per-generation time/cost budget (`MEAL_MAX_DURATION_MS`, `MEAL_MAX_COST_USD`, default 45s / $0.15). Usage is logged per run.
- The app provides general fitness and nutrition information, not medical advice.

## Project layout

```text
src/app                  Pages, layouts, and API routes
src/components           UI components
src/lib/agents           Chef, critics, orchestrator, training crew
src/lib/tools            Deterministic nutrition, price, allergen, trend tools
src/lib/llm               Provider adapters and failover
src/lib/db               Drizzle schema, client, reference data loader
src/lib/auth             Password hashing and sessions
scripts                  Seed and benchmark harness
tests                    Unit and crew tests
drizzle                  Generated SQL migrations
```

## Known limitations

- Food and price data are curated local reference tables, not a live USDA or grocery API.
- Auth covers registration, login, logout, and sessions; it does not include email verification or password reset.
- Live LLM behavior depends on provider availability and model access; the offline crew remains the fallback.
