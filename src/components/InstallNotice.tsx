import { useServices } from "../app/services";
import { useInstall } from "../lib/install";
import { useLive } from "../lib/useLive";
import { Button, Notice } from "./ui";

const STEPS_FOR_IPHONE = 'To install: tap the Share button in your browser, then "Add to Home Screen".';

/** A dismissible suggestion on the chat screen, shown only once the app has been used a little. */
export default function InstallNotice({ show }: { show: boolean }) {
  const { settings } = useServices();
  const { canPrompt, needsManualSteps, install } = useInstall();
  const dismissed = useLive(() => settings.isDismissed("install"), [settings]);

  if (!show || dismissed.loading || dismissed.value || (!canPrompt && !needsManualSteps)) return null;
  return (
    <Notice kind="info">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{canPrompt ? "Install Spend Sense on this device to open it like an app, even without internet." : STEPS_FOR_IPHONE}</span>
        <span className="flex gap-2">
          {canPrompt && <Button onClick={() => void install()}>Install</Button>}
          <Button variant="secondary" onClick={() => void settings.dismiss("install")}>
            Not now
          </Button>
        </span>
      </div>
    </Notice>
  );
}
