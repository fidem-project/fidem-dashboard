import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { OperationKind } from "@/entities/manifest/utils/operation-kind";
import type { OperationChoices } from "@/features/operations/utils/operation-choices";
import { isStatusFilter, type OperationFilters } from "@/features/operations/utils/operation-filters";

const GROUP_LABELS = {
  command_handler: "Commands",
  query_handler: "Queries",
  event_handler: "Event handlers",
} as const satisfies Record<OperationKind, string>;

/** The item of all operations. The items of the names carry a prefix, so no name can take this value. */
const ALL_OPERATIONS = "all";
const NAME_PREFIX = "operation:";

/** The filters of the list: by status, and by the name of the operation among the choices. */
export function OperationFilterBar({
  filters,
  choices,
  onChange,
}: {
  filters: OperationFilters;
  choices: readonly OperationChoices[];
  onChange: (filters: OperationFilters) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      <ToggleGroup
        type="single"
        variant="outline"
        spacing={0}
        aria-label="Status"
        value={filters.status}
        onValueChange={(status) => {
          // Pressing the pressed item clears the value: the filter stays as it was.
          if (isStatusFilter(status)) {
            onChange({ ...filters, status });
          }
        }}
      >
        <ToggleGroupItem value="all">All</ToggleGroupItem>
        <ToggleGroupItem value="running">Running</ToggleGroupItem>
        <ToggleGroupItem value="failed">Failed</ToggleGroupItem>
      </ToggleGroup>
      <OperationSelect
        operation={filters.operation}
        choices={choices}
        onChange={(operation) => {
          onChange({ ...filters, operation });
        }}
      />
    </div>
  );
}

/** The name of the address stays among the items when the choices do not have it. */
function OperationSelect({
  operation,
  choices,
  onChange,
}: {
  operation: string | null;
  choices: readonly OperationChoices[];
  onChange: (operation: string | null) => void;
}) {
  const isOffered = choices.some(({ names }) => operation !== null && names.includes(operation));
  return (
    <Select
      value={operation === null ? ALL_OPERATIONS : NAME_PREFIX + operation}
      onValueChange={(value) => {
        onChange(value === ALL_OPERATIONS ? null : value.slice(NAME_PREFIX.length));
      }}
    >
      <SelectTrigger aria-label="Operation" className="max-w-full min-w-48">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_OPERATIONS}>All operations</SelectItem>
        {operation !== null && !isOffered && <NameItem name={operation} />}
        {choices.map(({ kind, names }) => (
          <SelectGroup key={kind}>
            <SelectLabel>{GROUP_LABELS[kind]}</SelectLabel>
            {names.map((name) => (
              <NameItem key={name} name={name} />
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}

function NameItem({ name }: { name: string }) {
  return (
    <SelectItem value={NAME_PREFIX + name}>
      <code className="font-mono">{name}</code>
    </SelectItem>
  );
}
