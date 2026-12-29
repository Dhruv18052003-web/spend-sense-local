# AI evaluation report (milestone 4)

Real calls to OpenAI, scored against expected answers. Run with `OPENAI_API_KEY=sk-... npm run eval`
(`EVAL_SET=holdout` for the holdout set, `EVAL_MODELS=a,b` to choose models). A full run costs about 15 US cents.

## What is measured

- `evals/dataset.ts`: 82 messages. English, Hinglish, Devanagari, amount words ("dhai sau", "2.5k", "2 lakh"), relative dates,
  incomplete entries, income, spending questions, balance, greetings, several purchases in one message, attempts to trick it.
  Today is fixed at 2026-12-28 (a Monday) in Asia/Kolkata.
- `evals/holdout.ts`: 20 more messages written before the last prompt changes, for an honest second number.
- `evals/conversation.eval.ts`: a 12-turn conversation through the whole pipeline (real read call, real reply writer, real
  database code). Checks the money, the language of each reply (Hinglish stays in Latin letters, Devanagari stays in Devanagari)
  and how often the plain-English fallback had to replace the AI's wording.

## Results

| Run | gpt-6-luna | gpt-6.1-terra |
|---|---|---|
| Main set, first prompt | 79/82 (96%) | 80/82 (98%) |
| Holdout, before the prompt change | 19/20 (95%) | 20/20 (100%) |
| Main set, final prompt | 82/82 | 82/82 |
| Holdout, final prompt | 20/20 | 20/20 |
| Conversation (2 runs) | all checks pass, 0 fallbacks | not run |

Cost and speed per message, one read call plus one reply call for an expense:

| Model | Read call | Time | About per message |
|---|---|---|---|
| gpt-6-luna | 1,320 in / 100 out tokens | 1.7 s | $0.0002 |
| gpt-6.1-terra | 1,320 in / 90 out tokens | 2.8 s | $0.0018 |

**Default model: gpt-6-luna.** Same accuracy on these sets, ten times cheaper, and faster.

## How to read the 100%

The prompt was adjusted after the first run because of real misses, so the final numbers on those sets are optimistic.
What the adjustments fixed:

1. Several items for one total ("samosa aur chai 60") are ONE purchase, not several.
2. Requests to change, delete or undo an earlier entry are not new expenses. They belong on the Expenses screen.
3. New category names follow `group_item` (`food_beverages`), and the app adds every category whose words match
   the question, so "food" no longer depends on the AI remembering a category it invented earlier.

Expect real-world accuracy a little below these numbers on phrasing nobody has tried yet. Add new failures to
`dataset.ts` as they turn up, and rerun.

## Known limits

- "make the tea 100" is ambiguous (an expense or an edit). Both models log it as an expense. The user can fix it from the Expenses screen.
- A message that tries to rewrite the rules is refused even if it also contains a real expense. That is the safe choice.
- Only one purchase per message. Several amounts in one message get a polite "send one at a time".
- Spending questions need a period (today, yesterday, this month, last month, last N days). Without one the app asks.
- The sets were run in English-heavy conditions with Indian-style spending. Other regions and languages are untested.
