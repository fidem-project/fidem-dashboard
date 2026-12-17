import type { ReactNode } from "react";

import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/features/execution/components/form-field";

/** A field with a text of JSON. */
export function JsonField({
  label,
  hint,
  text,
  error,
  onChange,
}: {
  label: ReactNode;
  hint?: string;
  text: string;
  /** Why the text is not a value of the field, `null` when it is. */
  error: string | null;
  onChange: (text: string) => void;
}) {
  return (
    <FormField label={label} hint={hint} error={error}>
      {(control) => (
        <Textarea
          {...control}
          value={text}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          className="font-mono"
        />
      )}
    </FormField>
  );
}
