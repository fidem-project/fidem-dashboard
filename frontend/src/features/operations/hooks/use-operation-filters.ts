import { useSearchParams } from "react-router";

import { type OperationFilters, readFilters, writeFilters } from "@/features/operations/utils/operation-filters";

/**
 * The filters of the address and their setter. A change replaces the entry of the history: "back" leaves the list
 * rather than stepping through its filters.
 */
export function useOperationFilters(): [filters: OperationFilters, setFilters: (filters: OperationFilters) => void] {
  const [search, setSearch] = useSearchParams();
  const setFilters = (filters: OperationFilters) => {
    setSearch((current) => writeFilters(current, filters), { replace: true });
  };
  return [readFilters(search), setFilters];
}
