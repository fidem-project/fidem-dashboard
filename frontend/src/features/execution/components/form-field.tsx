import { type ReactNode, useId } from "react";

import { Label } from "@/components/ui/label";

/** The props that tie a control to the texts of its field. */
export interface ControlProps {
  readonly id: string;
  readonly "aria-describedby": string | undefined;
  readonly "aria-invalid": boolean;
}

/** A control under its label and hint, over the error of its value or a warning about it. */
export function FormField({
  label,
  hint,
  error = null,
  warning = null,
  children,
}: {
  label: ReactNode;
  hint?: string;
  error?: string | null;
  /** What to know before using the value, which is valid. */
  warning?: string | null;
  children: (control: ControlProps) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const noteId = `${id}-note`;
  const note = error ?? warning;
  const describedBy = [...(hint === undefined ? [] : [hintId]), ...(note === null ? [] : [noteId])].join(" ");
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {hint !== undefined && (
        <p id={hintId} className="text-muted-foreground text-sm">
          {hint}
        </p>
      )}
      {children({ id, "aria-describedby": describedBy || undefined, "aria-invalid": error !== null })}
      {note !== null && (
        <p id={noteId} className="text-destructive text-sm [overflow-wrap:anywhere]">
          {note}
        </p>
      )}
    </div>
  );
}
