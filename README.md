# Spend Sense Local

A private expense tracker you talk to. Say "Chips 50" or "Salary aayi 25000" in English, Hindi or Hinglish, then ask
"last month food ka kharcha?". It runs entirely in your browser: **there is no server**. Your data stays on your device,
and your OpenAI key is sent only to OpenAI.

> Status: milestone 2 of 6. The app shell, installable setup, security policy, deploy pipeline and the data layer
> (wallet, expenses, income, categories, edit and delete, queries, follow-up memory) are done and tested. Chat, onboarding
> and the screens arrive in the next milestones. See `spikes/m0-browser-openai/FINDINGS.md` for what was proven first.

Sister project with a server (Django and PostgreSQL): [spend-sense-AI-logbook](https://github.com/Dhruv18052003-web/spend-sense-AI-logbook).

## How it works

- **No server, no accounts.** A static site on GitHub Pages. Expenses, wallet and settings live in your browser (IndexedDB).
- **Bring your own key.** You paste an OpenAI API key once. It is stored on your device and used only for calls to `api.openai.com`.
- **Installable.** Add it to your phone's home screen. It opens offline, and chat needs internet.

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
npm run e2e        # builds, serves the production build, runs browser tests (first: npx playwright install chromium)
npm run build      # output in dist/
```

Pushes to `main` run lint, types, unit tests and browser tests, then deploy to GitHub Pages.
In the repository settings, set **Pages > Source** to **GitHub Actions** once.

## Tech stack

TypeScript, React 19, Vite, Tailwind 4, PWA (vite-plugin-pwa), IndexedDB with Dexie, Zod, Vitest, Playwright.

## License

Personal and educational use.
