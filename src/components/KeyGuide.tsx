/** Plain steps for someone who has never created an API key. */
export default function KeyGuide() {
  return (
    <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-100">
      <li>
        Open{" "}
        <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer" className="underline">
          platform.openai.com/api-keys
        </a>{" "}
        and sign in. A new account may need a payment method or some credit first.
      </li>
      <li>Choose "Create new secret key", give it any name, and copy it.</li>
      <li>
        <strong>Set a monthly spending limit</strong> in your OpenAI billing settings. Each chat message costs a fraction of a cent, so a small limit is plenty.
      </li>
      <li>Paste the key below and press "Test key".</li>
    </ol>
  );
}
