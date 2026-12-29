import type { ReactNode } from "react";

const H = ({ children }: { children: ReactNode }) => <h3 className="mt-4 text-base font-semibold text-slate-50">{children}</h3>;

/**
 * Plain-language privacy note. Every statement here is checked against what the code does
 * (see src/services/chat.test.ts: "sends only what the privacy note says").
 */
export default function Privacy() {
  return (
    <article aria-label="Privacy" className="space-y-2 text-sm leading-6 text-slate-100">
      <h2 className="text-lg font-semibold">Privacy</h2>
      <p>Spend Sense Local runs entirely in your browser. There is no account, and there is no server that belongs to this app.</p>

      <H>What stays on your device</H>
      <p>
        Your name, expenses, income, balance, chat history, settings and your OpenAI key are stored in this browser only. The app has no analytics, no
        advertising, no tracking and no cookies. Backup files you download stay wherever you save them. They hold your expenses but never your key.
      </p>

      <H>What is sent to OpenAI</H>
      <p>Chat needs OpenAI to understand your words and to write replies. Each time you send a chat message:</p>
      <ul className="list-disc space-y-1 pl-6">
        <li>
          <strong>To read it:</strong> your message, today's date, your time zone, and the list of your category names.
        </li>
        <li>
          <strong>To write the reply:</strong> your message and the facts of the result, such as the item, amount, date, category, your new balance, or the
          totals and up to 15 matching expenses for a question.
        </li>
        <li>
          <strong>With every request:</strong> your OpenAI key, so OpenAI knows whose account to charge. It goes only to api.openai.com.
        </li>
      </ul>
      <p>
        Your name, your backups, and the rest of your history are not sent. Adding things by hand on the Add page sends nothing at all. How OpenAI
        stores or uses what it receives is set by OpenAI's terms and the settings of your own OpenAI account, which this app cannot change. You can read
        them at openai.com/policies.
      </p>

      <H>Your OpenAI key</H>
      <p>
        The key is kept in this browser, and you can protect it with a passphrase in Settings. Nothing can make a key in a browser completely safe:
        harmful browser extensions, or someone using your unlocked device, could read it. Create the key with a <strong>monthly spending limit</strong> in
        your OpenAI account, and remove it from Settings whenever you like.
      </p>

      <H>Loading the app</H>
      <p>
        The app's files are downloaded from GitHub Pages, like any website, so GitHub can see that a visit happened. After the first visit the files are saved on
        your device, so the app opens without internet.
      </p>

      <H>Deleting your data</H>
      <p>
        Settings, then "Delete everything" removes your profile, expenses, chat, settings and key from this device. Clearing this site's data in your browser
        does the same. Because nothing is stored anywhere else, deleted data cannot be recovered, so download a backup first if you may want it.
      </p>
    </article>
  );
}
