# Spend Sense Local

A private expense tracker you talk to. Say "Chips 50" or "Salary aayi 25000" in English, Hindi or Hinglish, then ask
"last month food ka kharcha?". It runs entirely in your browser: **there is no server**. Your data stays on your device,
and your OpenAI key is sent only to OpenAI.

> Status: milestone 3 of 6. Done and tested: the app shell, installable setup, security policy, deploy pipeline, the data
> layer (wallet, expenses, income, categories, edit and delete, queries, follow-up memory), first-run setup with a guided
> OpenAI key step, Settings (profile, key replace and remove, optional passphrase protection, model picker), and backup
> and restore. Chat and the expenses screens arrive next. See `spikes/m0-browser-openai/FINDINGS.md` for what was proven first.

Sister project with a server (Django and PostgreSQL): [spend-sense-AI-logbook](https://github.com/Dhruv18052003-web/spend-sense-AI-logbook).

## How it works

- **No server, no accounts.** A static site on GitHub Pages. Expenses, wallet and settings live in your browser (IndexedDB).
- **Bring your own key.** You paste an OpenAI API key once. It is stored on your device and used only for calls to `api.openai.com`.
- **Installable.** Add it to your phone's home screen. It opens offline, and chat needs internet.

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
npm run e2e        # builds, serves the production build, runs browser tests (first: npx playwright install chromium)
npm run build      # output in dist/
```

Pushes to `main` run lint, types, unit tests and browser tests, then deploy to GitHub Pages.
In the repository settings, set **Pages > Source** to **GitHub Actions** once.

## Tech stack

TypeScript, React 19, Vite, Tailwind 4, PWA (vite-plugin-pwa), IndexedDB with Dexie, Zod, Vitest, Playwright.

## License

Personal and educational use.
