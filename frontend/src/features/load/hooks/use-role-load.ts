import { useEffect, useEffectEvent, useState } from "react";

import { useMetricsStore } from "@/entities/metrics/metrics-context";
import { type RoleLoad, roleLoad, type RoleTracks, updateTracks } from "@/features/load/utils/role-load";

/** The tab counts the load of the role again this often, not with each snapshot. */
const RECOUNT_MS = 1_000;

const NO_TRACKS: RoleTracks = new Map();

/**
 * The load of the role over the instances the page watches, counted once a second: the snapshots of many instances
 * would otherwise count it again many times a second. A gone instance keeps its history on the charts.
 */
export function useRoleLoad(liveIds: readonly string[]): RoleLoad {
  const store = useMetricsStore();
  const [tracks, setTracks] = useState(NO_TRACKS);
  const recount = useEffectEvent(() => {
    const live = new Map(liveIds.map((id) => [id, store.getMetrics(id)]));
    setTracks((previous) => updateTracks(previous, live));
  });
  useEffect(() => {
    const timer = setInterval(recount, RECOUNT_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return roleLoad(tracks);
}
