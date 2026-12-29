import { useState } from "react";
import { useInstall } from "../../lib/install";
import { Button, Notice, Section } from "../ui";

/** Always-available way to install, for people who closed the banner. */
export default function InstallSection() {
  const { canPrompt, needsManualSteps, installed, install } = useInstall();
  const [message, setMessage] = useState("");

  async function go() {
    const outcome = await install();
    setMessage(outcome === "accepted" ? "Installed. You can open it from your home screen or app list." : "No problem. You can install it any time from here.");
  }

  return (
    <Section title="Install on this device">
      {installed ? (
        <p className="text-sm text-slate-100">Installed. You are using the installed app.</p>
      ) : canPrompt ? (
        <>
          <p className="text-sm text-slate-100">Add Spend Sense to your home screen or app list. It opens in its own window and works without internet.</p>
          <Button onClick={go}>Install</Button>
        </>
      ) : needsManualSteps ? (
        <p className="text-sm text-slate-100">On iPhone and iPad: tap the Share button in Safari, then "Add to Home Screen".</p>
      ) : (
        <p className="text-sm text-slate-100">
          Your browser has not offered to install this app. In Chrome or Edge, look for the install icon in the address bar; in Firefox on a computer, the app
          just runs in a tab.
        </p>
      )}
      {message && <Notice kind="success">{message}</Notice>}
    </Section>
  );
}
