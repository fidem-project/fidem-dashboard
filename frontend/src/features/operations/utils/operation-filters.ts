import type { OperationSummary } from "@/protocol.gen";

const STATUS_PARAM = "status";
const OPERATION_PARAM = "operation";

/** The statuses the list filters by: `failed` leaves out the cancelled operations. */
const STATUS_FILTERS = ["all", "running", "failed"] as const;

export type StatusFilter = (typeof STATUS_FILTERS)[number];

/** The filters of the list, kept in the address so that "back" returns to the filtered list. */
export interface OperationFilters {
  readonly status: StatusFilter;
  /** The name of the operation, of any kind; `null` for all of them. */
  readonly operation: string | null;
}

export function isStatusFilter(value: unknown): value is StatusFilter {
  return STATUS_FILTERS.some((status) => status === value);
}

/** The filters of the query. An unknown status counts as all of them. */
export function readFilters(search: URLSearchParams): OperationFilters {
  const status = search.get(STATUS_PARAM);
  return { status: isStatusFilter(status) ? status : "all", operation: search.get(OPERATION_PARAM) };
}

/** The query with the filters, the other parameters kept. A filter of everything leaves its parameter out. */
export function writeFilters(search: URLSearchParams, { status, operation }: OperationFilters): URLSearchParams {
  const written = new URLSearchParams(search);
  setOrDelete(written, STATUS_PARAM, status === "all" ? null : status);
  setOrDelete(written, OPERATION_PARAM, operation);
  return written;
}

function setOrDelete(search: URLSearchParams, name: string, value: string | null): void {
  if (value === null) {
    search.delete(name);
  } else {
    search.set(name, value);
  }
}

export function matchesFilters({ status, name }: OperationSummary, filters: OperationFilters): boolean {
  return (filters.status === "all" || status === filters.status) && (filters.operation ?? name) === name;
}
