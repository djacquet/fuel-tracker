# 11. Agent, ask mode

Date: 2026-12-23 · Status: Accepted

## Context

Milestone 6 adds the Fuel Analyst's first job: answering questions about a garage in plain English,
with exact numbers and inline charts. The design puts the agent and its tools in the C# API, says
answers stream over AppSync `agent.token` events, and asks for limits on demo use and cost. Demo
visitors never connect to AppSync (ADR 0010), and the API publishes to AppSync with one signed HTTP
request per event.

## Decision

- **Our own tool loop on the Messages API.** `FuelTracker.Agent` calls Claude through the official
  `Anthropic` NuGet package and runs the loop itself: at most 8 tool calls and 30 seconds per question,
  a status event per tool, and one `agent_runs` row per question. Rejected: the SDK's tool runner (no
  clean hook for the cap, the deadline and the logging) and Managed Agents (the tools read our database
  inside the API; a hosted loop would need them exposed back to it).
- **Answers stream as server-sent events from `POST /agent/ask`, not over AppSync.** The browser reads
  them with `fetch`, since `EventSource` can't POST or send the token. This works for demo visitors and
  costs no AppSync operations. Events: `status`, `text`, `chart`, then `done` (run id, questions left) or
  `error` (code, message). Problems found before the stream starts (validation, quota, agent off) are
  ordinary problem responses. This replaces the design's `agent.token`.
- **Models.** Signed-in callers use `claude-sonnet-5-5`, demo visitors `claude-haiku-5-5`, both at effort
  `low` with adaptive thinking (configurable under `Agent`). Sonnet requests opt into server-side
  refusal fallbacks (`fallbacks: "default"`); Haiku has none. A refusal ends the answer with a polite
  error.
- **Read-only tools, scoped to the caller.** `list_vehicles`, `list_stations`, `query_fillups` (at most
  50 rows, with a total), `aggregate` and `chart_spec`, all reading `CallerContext.UserId` (the demo
  garage for anonymous callers). Totals come from `Domain/Stats/FillupStats`, a port of the dashboard's
  rules (tanks, gallon-weighted price, miles-over-gallons MPG, cost per mile with miles driven), so the
  agent and the KPI tiles agree.
- **Chart specs carry no data.** `chart_spec` names one of the dashboard's charts plus filters; the
  browser draws it from the fill-ups it already holds. A new `priceVsMpg` kind covers price against MPG.
- **Memory lives in the browser.** Each question carries up to 6 earlier question/answer pairs as plain
  text. The server keeps no conversation, only the run log (no answer text).
- **Limits.** 10 questions per anonymous uid and 20 per signed-in uid in any 24 hours, counted from
  `agent_runs.caller_uid`; one question at a time per uid and 5 per minute (in memory, per instance);
  answers capped at 2,048 tokens for the demo and 4,096 signed in; plus a monthly spend limit on the
  Claude Console account.
- **Credentials.** Production reads `Anthropic:ApiKey` from Secret Manager; without it the agent is off
  and the endpoint answers 503. In development a missing key falls back to `ANTHROPIC_API_KEY` or an
  `ant auth login` profile.

## Consequences

- `agent_runs` lands in M6 rather than M7, with `caller_uid`, `model`, `status` and
  `cache_read_tokens` beyond the design's columns.
- Quotas and the one-at-a-time rule are per instance for the gate and per database for the daily count;
  with Cloud Run capped at 2 instances that is close enough.
- Tests script the model through `IModelClient`; no test calls the real API. Evals over the demo garage
  come in milestone 7.
- Answers use US units only; the dashboard's metric switch does not reach the agent yet.
