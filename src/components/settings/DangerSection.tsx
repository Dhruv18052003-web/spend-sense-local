import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useServices } from "../../app/services";
import { deleteAllData } from "../../services/backup";
import { Button, Field, inputClass, Section } from "../ui";

export default function DangerSection() {
  const { db, settings } = useServices();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  async function wipe() {
    setBusy(true);
    settings.lock();
    await deleteAllData(db);
    navigate("/setup", { replace: true });
  }

  return (
    <Section title="Delete everything">
      <p className="text-sm text-slate-100">Removes your profile, expenses, chat, settings and OpenAI key from this device. This cannot be undone, so download a backup first.</p>
      <Field label='Type "DELETE" to confirm' htmlFor="delete-confirm">
        <input id="delete-confirm" value={text} onChange={(e) => setText(e.target.value)} className={inputClass} autoComplete="off" />
      </Field>
      <Button variant="danger" onClick={wipe} disabled={text !== "DELETE" || busy}>
        Delete all my data
      </Button>
    </Section>
  );
}
