import { useState } from "react";
import { AI_ERROR_HELP, AiError, listModels } from "../ai/openai";
import { chatModelCandidates, pickDefaultModel } from "../ai/models";
import { checkKeyFormat, SettingsError } from "../services/settings";
import { Button, Field, inputClass, Notice } from "./ui";

export interface TestedKey {
  key: string;
  models: string[];
  defaultModel: string | null;
}

/**
 * Paste a key, press "Test key", and only then can it be saved.
 * Shared by the first-run setup and by Settings (replace key).
 */
export default function ApiKeyForm({
  id,
  onTested,
  onReset,
  disabled,
}: {
  id: string;
  onTested: (result: TestedKey) => void;
  onReset?: () => void;
  disabled?: boolean;
}) {
  const [value, setValue] = useState("");
  const [shown, setShown] = useState(false);
  const [state, setState] = useState<{ kind: "idle" } | { kind: "testing" } | { kind: "ok"; count: number } | { kind: "error"; message: string }>({ kind: "idle" });

  async function test() {
    setState({ kind: "testing" });
    try {
      const key = checkKeyFormat(value);
      const all = await listModels(key);
      const models = chatModelCandidates(all);
      setState({ kind: "ok", count: models.length });
      onTested({ key, models, defaultModel: pickDefaultModel(models) });
    } catch (e) {
      onReset?.();
      if (e instanceof AiError) setState({ kind: "error", message: AI_ERROR_HELP[e.kind] });
      else if (e instanceof SettingsError) setState({ kind: "error", message: e.message });
      else setState({ kind: "error", message: AI_ERROR_HELP.unknown });
    }
  }

  return (
    <div className="space-y-3">
      <Field label="OpenAI API key" htmlFor={id} hint="Stays on this device. It is sent only to OpenAI.">
        <div className="flex gap-2">
          <input
            id={id}
            type={shown ? "text" : "password"}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (state.kind !== "idle") {
                setState({ kind: "idle" });
                onReset?.();
              }
            }}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            disabled={disabled}
            className={inputClass}
          />
          <Button variant="secondary" onClick={() => setShown((s) => !s)} aria-pressed={shown} disabled={disabled}>
            {shown ? "Hide" : "Show"}
          </Button>
        </div>
      </Field>
      <Button onClick={test} disabled={disabled || !value.trim() || state.kind === "testing"}>
        {state.kind === "testing" ? "Testing..." : "Test key"}
      </Button>
      {state.kind === "ok" && <Notice kind="success">The key works. {state.count} chat models are available.</Notice>}
      {state.kind === "error" && <Notice kind="error">{state.message}</Notice>}
    </div>
  );
}
