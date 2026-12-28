import { useState } from "react";
import { useServices } from "../../app/services";
import { AI_ERROR_HELP, AiError, listModels } from "../../ai/openai";
import { chatModelCandidates } from "../../ai/models";
import { useLive } from "../../lib/useLive";
import { Button, Field, inputClass, Notice, Section } from "../ui";

export default function ModelSection({ refreshKey }: { refreshKey: number }) {
  const { settings } = useServices();
  const [tick, setTick] = useState(0);
  const { value: model, loading: modelLoading } = useLive(() => settings.getModel(), [settings, tick]);
  const [models, setModels] = useState<string[] | null>(null);
  const [choice, setChoice] = useState("");
  const [message, setMessage] = useState<{ kind: "success" | "error" | "info"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    setMessage(null);
    try {
      const key = await settings.getApiKey();
      if (!key) {
        setMessage({ kind: "info", text: "Add or unlock your key first." });
        return;
      }
      const list = chatModelCandidates(await listModels(key));
      setModels(list);
      setChoice(model && list.includes(model) ? model : (list[0] ?? ""));
    } catch (e) {
      setMessage({ kind: "error", text: e instanceof AiError ? AI_ERROR_HELP[e.kind] : AI_ERROR_HELP.unknown });
    } finally {
      setLoading(false);
    }
  }

  async function save() {
    await settings.setModel(choice);
    setTick((t) => t + 1);
    setMessage({ kind: "success", text: `Using ${choice}.` });
  }

  return (
    <Section title="AI model" key={refreshKey}>
      <p className="text-sm text-slate-100">
        Current model: <strong>{modelLoading ? "Loading..." : (model ?? "not chosen yet")}</strong>
      </p>
      <p className="text-xs text-slate-300">OpenAI retires models from time to time. If chat stops working with a "model not available" message, pick another one here.</p>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      {models === null ? (
        <Button variant="secondary" onClick={load} disabled={loading}>
          {loading ? "Loading..." : "Choose a different model"}
        </Button>
      ) : (
        <div className="space-y-3">
          <Field label="Model" htmlFor="model-choice" hint="Smaller models are cheaper and faster.">
            <select id="model-choice" value={choice} onChange={(e) => setChoice(e.target.value)} className={inputClass}>
              {models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
          <Button onClick={save} disabled={!choice}>
            Use this model
          </Button>
        </div>
      )}
    </Section>
  );
}
