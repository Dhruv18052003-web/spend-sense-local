# Milestone 0 findings

Question: can a static page, with no server, call OpenAI directly and keep the data in the browser?

**Answer: yes.** 13 of 13 automated checks pass in real Chromium (`npm run check`, needs `OPENAI_API_KEY`).

## What was proven

| Check | Result |
|---|---|
| OpenAI accepts browser requests (CORS) from `https://dhruv18052003-web.github.io` and `http://localhost:5173` | Yes. Preflight allows the `authorization` and `content-type` headers |
| `GET /v1/models` from the page | Works (95 models for this key, including non-chat ones, so the model picker must filter) |
| Structured JSON output with a strict schema, validated by Zod | Works, including nullable fields and a nested nullable object |
| One call replaces intent + extraction + query extraction | 10 of 10 test messages correct on both models, including Hindi script, Hinglish, relative dates ("kal"), missing amount or item, and questions |
| Invalid key | Reported as `invalid_key` |
| Retired or unknown model | Reported as `model_not_found` |
| Content Security Policy in a `<meta>` tag | Page works, `api.openai.com` is allowed, any other site is blocked |
| IndexedDB (Dexie) | Expense and wallet commit together, a failed transaction leaves nothing behind, data survives reload |

## Cost and speed per chat message (one AI call, about 450 input tokens)

| Model | Correct | Average time | Cost per message | Messages per $1 |
|---|---|---|---|---|
| gpt-6.1-terra | 10/10 | 2.4 s | about $0.00076 | about 1,300 |
| gpt-6-luna | 10/10 | 1.4 s | about $0.00008 | about 12,000 |

The old backend made 4 to 6 calls per message, so this design is several times cheaper again.
Default suggestion for version 1: `gpt-6-luna`, with the model picker for anyone who wants more accuracy.
The sample is 10 messages. Milestone 4 needs a larger Hinglish test set before the default is final.

## Not yet verified
- The real GitHub Pages origin end to end (only the preflight was checked).
- Firefox and Safari, and iPhone home-screen installs.
- Persistent storage: headless Chromium refused `navigator.storage.persist()`. Real browsers decide differently, and Safari can clear site data after a period of no use. This is why export and import is in version 1.
- Response to a 429 (rate limit) and to a key with no credit: the mapping is written, but only 401 and unknown-model were triggered for real.

## Decisions this spike supports
- Plain `fetch`, no OpenAI SDK.
- No `temperature` parameter (not needed, and some models restrict it).
- Strict JSON schema output, always re-validated with Zod.
- A meta-tag CSP is enough on GitHub Pages: scripts from self only, connections to self and `api.openai.com` only.
