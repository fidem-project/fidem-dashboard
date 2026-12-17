import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "@/features/execution/components/form-field";
import type { Instance } from "@/protocol.gen";

/** The item of any instance. The items of the instances carry a prefix, so no ID can take this value. */
const ANY_INSTANCE = "any";
const ID_PREFIX = "instance:";

/** The instance to run on. A chosen instance that is gone stays chosen: the message must not go elsewhere unasked. */
export function InstanceField({
  instances,
  chosenId,
  onChoose,
}: {
  instances: readonly Instance[];
  chosenId: string | null;
  onChoose: (instanceId: string | null) => void;
}) {
  const isGone = chosenId !== null && !instances.some(({ id }) => id === chosenId);
  return (
    <FormField label="Instance">
      {(control) => (
        <Select
          value={chosenId === null ? ANY_INSTANCE : ID_PREFIX + chosenId}
          onValueChange={(value) => {
            onChoose(value === ANY_INSTANCE ? null : value.slice(ID_PREFIX.length));
          }}
        >
          <SelectTrigger {...control} className="max-w-full min-w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY_INSTANCE}>Any instance</SelectItem>
            {isGone && <SelectItem value={ID_PREFIX + chosenId}>{chosenId}</SelectItem>}
            {instances.map(({ id }) => (
              <SelectItem key={id} value={ID_PREFIX + id}>
                {id}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}
