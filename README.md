# Spend Sense Local

A private expense tracker you talk to. Say "Chips 50" or "Salary aayi 25000" in English, Hindi or Hinglish, then ask
"last month food ka kharcha?". It runs entirely in your browser: **there is no server**. Your data stays on your device,
and your OpenAI key is sent only to OpenAI.

**Try it: https://dhruv18052003-web.github.io/spend-sense-local/** (bring your own OpenAI key).

> Status: **all six milestones are built**. The app works end to end: setup, chat, expenses with edit and delete, entering things
> by hand, backup and restore, install on a phone, and a privacy note. It is tested in Chrome, Firefox and Safari's engine,
> and passes an automated accessibility check on every screen. It is live and works in desktop Chrome, but has **not** yet been tried on a real phone or in real Safari.
> Evidence for the AI part is in `evals/REPORT.md`; what was proven first is in `spikes/m0-browser-openai/FINDINGS.md`.

Sister project with a server (Django and PostgreSQL): [spend-sense-AI-logbook](https://github.com/Dhruv18052003-web/spend-sense-AI-logbook).

## What it looks like

| Chat | Expenses (editing one) |
|---|---|
| ![Chat on a phone](docs/screenshots/chat-phone.png) | ![Expenses on a phone](docs/screenshots/expenses-phone.png) |

![Add an expense or money by hand](docs/screenshots/add-desktop.png)

## What you can do

- **Chat** in English, Hindi or Hinglish: "Chips 50", "kal auto 120", "Salary aayi 25000", "food ka kharcha last month?", "balance kitna hai?".
  If a detail is missing it asks, and a plain `50` finishes the entry.
- **Expenses**: see every entry, change the item, amount, date or category, or delete it. Your balance is corrected and a note
  appears in the chat.
- **Add by hand**: enter an expense or money you received without chat. Works with no OpenAI key and no internet.
- **Settings**: your OpenAI key (test, replace, remove, optional passphrase), the AI model, backup and restore, and delete everything.

## How it works

- **No server, no accounts.** A static site on GitHub Pages. Expenses, wallet and settings live in your browser (IndexedDB).
- **Bring your own key.** You paste an OpenAI API key once. It is stored on your device and used only for calls to `api.openai.com`.
- **Installable.** Add it to your phone's home screen. It opens offline, and chat needs internet.

## How a message is handled

1. A short reply to a question the app just asked (for example `50` after "How much did the coffee cost?") is handled
   with no AI call at all.
2. Anything else goes to **one** AI call that returns strict, checked JSON: what the user meant, the amount, the date,
   the category, and the reply when no data is needed (greetings, questions back to you).
3. The app's own rules take over. Amounts must be above zero, dates cannot be in the future, and the AI can never invent a
   category the rules reject. Date ranges and totals are worked out in code, never by the AI.
4. One more call writes the confirmation or the answer in your own language and script. If it is unavailable, or states a
   different amount than the one saved, a plain English reply with the correct numbers is used instead.

## Your data and your key

- **First run:** a short setup asks for your name, starting amount, currency and your OpenAI key. You can skip the key and add it later.
- **Test before saving:** the key is checked with OpenAI first. A wrong key is never saved.
- **Settings:** replace or remove the key, switch the AI model, and optionally protect the key with a passphrase (you type it each time you open the app).
- **Backup:** download everything as a file and restore it later, or export a spreadsheet of your expenses. A backup never contains your key.
- **Delete everything:** one button wipes the device (type DELETE to confirm).

## Security notes

- A Content Security Policy (set in a `<meta>` tag, because GitHub Pages cannot send headers) lets the page load only its own
  scripts and connect only to itself and `api.openai.com`. This is what stops other sites from receiving your key.
- A key stored in a browser can't be made fully safe from malicious browser extensions or someone using your unlocked device.
  Create a key with a **monthly spending limit** in your OpenAI account.
- Few dependencies, all pinned to exact versions.

## Development

Needs Node.js 22 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm run lint
npm run typecheck
npm test           # unit tests
npm run e2e        # builds, serves the production build, runs browser tests in Chrome, Firefox and Safari's engine
                   # (first: npx playwright install chromium firefox webkit)
OPENAI_API_KEY=sk-... npm run eval   # scores the AI against 100+ real messages (about 15 US cents, see evals/REPORT.md)
npm run build      # output in dist/
```

The unit tests wait for a database to load, so they allow generous time limits. Run one test suite at a time: starting
several at once on a small machine can still make them time out.

Pushes to `main` run lint, types, unit tests and browser tests, then deploy to GitHub Pages.
In the repository settings, set **Pages > Source** to **GitHub Actions** once.

## Quality checks

Every push to `main` runs these on GitHub before anything is published:

- **Types and lint**, with no warnings allowed.
- **Unit tests** (about 270): the money rules, dates in your time zone, the AI pipeline against a scripted fake AI, backup and restore,
  and every screen.
- **Browser tests** in Chrome, Firefox and Safari's engine (WebKit): setup, chat, expenses, offline use, install, passphrase lock,
  restore and delete. A pretend OpenAI is used, so the tests cost nothing.
- **Accessibility**: an automated WCAG 2.1 AA scan (axe) of every screen, including error and editing states.
- **Security policy**: tests that the page can only talk to itself and OpenAI, and that the key never appears in a URL, `localStorage` or a backup.

Not covered by automation: a real phone, real Safari on an iPhone, and a screen reader. Try those yourself before sharing widely.

## Tech stack

TypeScript, React 19, Vite, Tailwind 4, PWA (vite-plugin-pwa), IndexedDB with Dexie, Zod, Vitest, Playwright.

## License

Personal and educational use.
