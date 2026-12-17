import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/features/execution/components/form-field";

/** The idempotency key of a command. */
export function KeyField({
  value,
  isOfAnotherMessage,
  onChange,
  onGenerate,
}: {
  value: string;
  /** Whether the key has already run with another message. */
  isOfAnotherMessage: boolean;
  onChange: (value: string) => void;
  onGenerate: () => void;
}) {
  return (
    <FormField
      label="Idempotency key"
      hint="Run the same message with the same key to repeat a failed command: the writes it has made are skipped."
      warning={
        isOfAnotherMessage
          ? "This key has already run with another message: the writes made then will be skipped for this one."
          : null
      }
    >
      {(control) => (
        <div className="flex flex-wrap gap-2">
          <Input
            {...control}
            value={value}
            onChange={(event) => {
              onChange(event.target.value);
            }}
            spellCheck={false}
            autoComplete="off"
            className="w-96 max-w-full font-mono"
          />
          <Button type="button" variant="outline" onClick={onGenerate}>
            Generate
          </Button>
        </div>
      )}
    </FormField>
  );
}
