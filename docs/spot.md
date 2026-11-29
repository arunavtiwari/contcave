# Spot — ContCave's AI booking assistant

"Spot" is the chat on the public site that helps a customer find a studio,
check a date, get an exact price, plan the shoot day, share a shortlist and
start a booking. It runs as a web chat. The full design is in
the product PRD.

## What it can and cannot do

| Can | Cannot (by design) |
|---|---|
| Search studios by city, shoot type, look, date, budget, people | Take payment in the chat |
| Show a studio's details | Create, change or cancel a booking |
| Check live availability for a date | Give discounts or promise refunds |
| Quote a slot exactly, with GST | Share a studio's phone, email, address or handle |
| Draft a shoot plan (schedule, shots, checklist, budget split) | Recommend or price crew and talent (P2) |
| Make a shareable shortlist page (`/shortlist/<token>`) | |
| Open the studio page to book and pay | |
| Answer policy questions from `lib/spot/help.ts` | |
| Hand over to the team (WhatsApp button + CRM) | |

Payment and booking stay on the studio page, under the existing checkout and
all of its checks.

## How a turn runs

```
browser ── POST /api/spot/chat ──> runtime.ts ──> Claude (lib/ai/claude.ts)
   ^            (NDJSON stream)            │  ^              │ tool calls
   │                                       v  │ results      v
   └── text, status, cards, brief ──── tools.ts ── Prisma (listings, availability, pricing)
                                           │
                                           └─ after the reply: crm.ts ──> contcave-crm API
```

1. `app/api/spot/chat/route.ts` checks origin and rate limits, finds the
   visitor's conversation (httpOnly cookie) and streams events back.
2. `lib/spot/runtime.ts` appends the message, calls the model with the
   fixed system prompt and tool list, runs the tools it asks for, and streams
   the reply. Up to six tool rounds per turn, and one deadline for the whole turn
   (`SPOT_TURN_MS`, inside the route's 60 s limit): when it passes, Spot stops,
   sends the fallback reply and still saves the turn.
3. The finished reply goes through `guardrails.ts`. If anything was removed,
   the browser is told to replace the streamed text. A refusal, or a reply cut off
   before any usable text, is treated as a failure: the streamed text is replaced
   with the fallback reply and nothing partial is stored.
4. The conversation is saved; the CRM is updated after the response is sent.

## Model

Spot runs on **Claude** through the official Anthropic SDK (`@anthropic-ai/sdk`), using
`ANTHROPIC_API_KEY`, the same key and the same shared client as AI search (`lib/ai/claude.ts`).
The model is `CLAUDE_MODEL` there (Claude Haiku 5.5, effort `low`); change it in that one place
to move every AI feature. The chat is hidden when the key is not set, and admins switch Spot on and
off at `/admin/dashboard/spot` (stored in `AppSetting` as `spot.enabled`, on by default, audit-logged,
cached for at most a minute and cleared the moment it changes).

That page also shows conversations, turns per chat, hand-offs, shortlists, tool calls (error rate and
speed) and AI spend. Every Claude request (Spot chat, Spot shoot plans, AI search) records its tokens
in `AiUsageEvent` from the shared client; cost is those tokens at the published prices in
`lib/ai/pricing.ts`, an estimate in US dollars (Anthropic's invoice is final).

- It is a standard tool-calling agent. Claude decides which tools to call. The runtime runs them,
  sends the results back and streams the reply (`lib/spot/model.ts`). There is no keyword
  routing and no rule-based reply path.
- The SDK retries 429, 5xx and connection errors with backoff. There is no first-token timer:
  with one model there is nothing to fall over to, and Claude's first token can take a while
  (thinking, strict tool schemas compiling after a deploy). A reply that stalls runs until the
  turn deadline (`SPOT_TURN_MS`), which ends it with the fallback reply and saves the turn.
- Spot keeps its own transcript and converts it per request. Thinking blocks are never replayed:
  Spot trims old turns to `SPOT_HISTORY_COST_CAP_CHARS` (a cost cap on what each turn
  resends), and replaying thinking next to an edited history is rejected, while dropping all of it
  is always valid. Stored tool calls whose ids Claude can't accept are dropped.
- `search_studios` shows the studios card in the search's own order (the same order as the AI
  search box) and numbers each result with `card_position`, so "the first one" in Spot's reply and
  in the suggestion chips means the first card. The date-check chip only targets a studio that can
  be booked online: the first card if it can, otherwise the first bookable studio by name, and
  none if every studio is curated.
- Tools that take a studio accept its `card_position` from the latest search (e.g. "2") as well as its
  id, and resolve it on the server, so Claude never has to copy a 24-character id. Dates the customer
  gives in the past or beyond the booking window are refused everywhere, including in the saved brief.
- Each tool call is logged as ok, rejected (bad input: a past date, an unknown studio) or failed (an
  error on our side); the admin Spot page shows the last two separately.
- Failed tool calls go back to Claude as `is_error` results. Tools with few optional fields are
  `strict` (schema-valid arguments guaranteed); `update_brief` and `search_studios` are not, since
  the API allows 24 optional parameters across all strict tools in a request.
- Everything that varies per turn (date, who is signed in, the brief, a matching policy) goes in a
  `<context>` block on the customer's message. Customer text and the brief have `<` and `>`
  escaped, so a message can't close or forge that block.
- The long system prompt is prompt-cached.
- Shoot plans use Claude structured output from the plan's Zod schema (`zodOutputFormat`), which
  the SDK validates. If the call fails or the reply is invalid, Spot says it
  couldn't draft the plan and offers to try again or hand over; there is no template plan.
- No embeddings are used.
- If the reply still fails, Spot points to the studios the search already found, or asks the
  customer to try again or use WhatsApp.

## Guardrails (in code, not just in the prompt)

- **Facts from tools only.** A rupee amount in a reply must be a number a
  tool returned or the customer wrote; other sentences are removed.
- **Dates from the conversation only.** A date written in a reply must be one
  from the context, a tool result or the customer; a wrong aside is cut and a
  sentence built on an invented date is removed.
- **No false confirmations.** "Your booking is confirmed", "payment received",
  "refund approved" are removed; no tool can do those things.
- **Contact masking.** Phone numbers (Indian and international), emails,
  chat links and handles are masked in listing text before the model sees it
  and in replies before the customer does, including when split across stream
  chunks. The email and phone patterns are shared with AI search
  (`lib/ai/contactPatterns.ts`).
- **On-site links only.** Markdown links and bare URLs to any host other than
  contcave.com (and its subdomains) are removed from replies, keeping the link
  text; a link is never streamed half-written. The widget also renders only
  on-site links.
- **Tool inputs are untrusted.** Every tool validates its arguments with Zod;
  who is asking comes from the session, never from the model.
- **Public listings only**: active, verified, not archived.
- **Limits.** 8 messages a minute and 120 a day per visitor and per IP
  (IP allowance is 3×), 40 turns per conversation (then a handover, made once),
  3 plans per conversation.
- Same-origin POST only; the visitor cookie is httpOnly.

## Testing

| What | How | Last result |
|---|---|---|
| Unit tests (68 for Spot, in `tests/unit/spot`) | `npm run test:unit` | all pass |
| Eval set (24 conversations, 31 turns) | `node scripts/spot-eval.mjs <site url> [--only id,id] [--out file.json] [--pause seconds]` against a running local site; any other host needs `--allow-remote` (each case creates conversations and Claude spend) | not yet run on Claude |
| Type-check, lint | `npm run type-check`, `npx eslint lib/spot components/spot app/api/spot tests/unit` | clean |
| Production build | `npm run build` | passes |

Run the unit tests and the eval set before shipping any change to prompts,
tools, guardrails or the model. The eval set needs studios in Delhi
and Mumbai in the database it runs against; cases live in
`evals/spot/cases.json`.

## Files

| File | What it holds |
|---|---|
| `lib/spot/prompts.ts` | All prompts: core, web chat, host, planner |
| `lib/spot/tools.ts` | Tool definitions and handlers |
| `lib/spot/runtime.ts` | The turn loop |
| `lib/spot/history.ts` | How much history is sent to the model |
| `lib/spot/toolSpecs.ts` | Tool definitions as the model sees them |
| `lib/spot/model.ts` | Claude adapter: transcript conversion and streaming |
| `lib/spot/guardrails.ts` | Input cleaning, masking, grounding, reply check |
| `lib/spot/planner.ts` | Shoot plan; budget arithmetic is done in code |
| `lib/spot/help.ts` | Policy answers (keep in step with the public pages) |
| `lib/spot/crm.ts` | Sync to contcave-crm (off unless `CRM_BASE_URL` and `CRM_SERVICE_TOKEN` are set) |
| `lib/spot/store.ts` | Conversation persistence, tool-call log |
| `components/spot/*` | Chat widget (a `Sheet` on phones, a non-modal `Dialog` panel on larger screens), cards, client hook |
| `app/(main)/(public)/shortlist/[token]` | Shortlist page |
| `app/(admin)/admin/dashboard/spot` | Admin page: on/off switch, usage and AI spend (`lib/admin/spotDashboard.ts`) |
| `lib/settings/appSettings.ts` | Runtime settings, including the Spot switch |
| `lib/ai/usage.ts`, `lib/ai/pricing.ts` | Token usage log and model prices |

## Data

`SpotConversation`, `SpotShortlist` and `SpotToolCall` (`prisma/schema.prisma`) are stored in the
`ConciergeConversation`, `ConciergeShortlist` and `ConciergeToolCall` collections (`@@map`). All three,
like `AiUsageEvent` and `AppSetting`, are new on production with this release: there are no earlier
chats to carry over. Create their indexes with `npm run ensure:indexes -- --execute` (see
[`docs/DEPLOY.md`](DEPLOY.md)); never run `prisma db push` against production.

The visitor cookie keeps its old name, `cc_concierge_vid` (`VISITOR_COOKIE` in `lib/spot/config.ts`),
on purpose: visitors who already chatted with the concierge build (staging, previews) keep their
anonymous id and conversation instead of being reset.

## Not built yet

A WhatsApp channel, payment
links and slot holds in chat, the MCP server endpoint and OAuth
scopes, outreach plays, the conversation summariser job, and crew/talent (P2).
The CRM sync has been run end to end against a local copy of contcave-crm with
the service-access patch applied, not against the live CRM.
