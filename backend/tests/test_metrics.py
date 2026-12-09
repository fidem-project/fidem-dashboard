import pytest

from fidem_dashboard.metrics import InvalidSnapshotError, MetricsWindow, merge
from fidem_dashboard.protocol import InstanceMetrics
from tests.agents import instance_metrics, operation, uptimes


class TestMerge:
    def test_replaces_operations_of_newer_snapshot_and_keeps_the_rest_of_older(self) -> None:
        older = instance_metrics(10, operation("pay", 1), operation("cancel", 1), full=True, loop_lag_max=0.5)
        newer = instance_metrics(11, operation("cancel", 2), loop_lag_max=0.1)

        merged = merge(older, newer)

        assert merged == instance_metrics(
            11,
            operation("pay", 1),
            operation("cancel", 2),
            full=True,
            loop_lag_max=0.5,
        )

    def test_tells_command_from_event_handler_of_same_name(self) -> None:
        older = instance_metrics(10, operation("paid.ship", 1), full=True)
        newer = instance_metrics(11, operation("paid.ship", 1, kind="event_handler"))

        merged = merge(older, newer)

        assert merged == instance_metrics(
            11,
            operation("paid.ship", 1),
            operation("paid.ship", 1, kind="event_handler"),
            full=True,
        )

    def test_takes_newer_full_snapshot_whole(self) -> None:
        older = instance_metrics(30, operation("pay", 5), loop_lag_max=0.9)
        newer = instance_metrics(2, operation("cancel", 1), full=True)

        assert merge(older, newer) == newer


def full_without_buckets() -> InstanceMetrics:
    snapshot = instance_metrics(1, full=True)
    del snapshot["metrics"]["duration_buckets"]
    return snapshot


class TestWindow:
    def test_is_empty_before_first_snapshot(self) -> None:
        window = MetricsWindow()

        assert (window.snapshots, window.current) == ((), None)

    @pytest.mark.parametrize(
        argnames=("snapshot", "reason"),
        argvalues=[
            pytest.param(instance_metrics(1), "the first snapshot is not full", id="first-not-full"),
            pytest.param(full_without_buckets(), "a full snapshot without duration_buckets", id="full-without-buckets"),
        ],
    )
    def test_rejects_snapshot_it_cannot_start_with(self, snapshot: InstanceMetrics, reason: str) -> None:
        window = MetricsWindow()

        with pytest.raises(InvalidSnapshotError, match=reason):
            window.add(snapshot)

        assert (window.snapshots, window.current) == ((), None)

    def test_keeps_every_snapshot_of_last_5_minutes(self) -> None:
        window = MetricsWindow()
        added = [instance_metrics(0, full=True), *(instance_metrics(uptime) for uptime in range(1, 301))]

        for snapshot in added:
            window.add(snapshot)

        assert window.snapshots == tuple(added)

    def test_keeps_last_snapshot_of_each_10_seconds_from_5_to_15_minutes(self) -> None:
        window = MetricsWindow()
        window.add(instance_metrics(0, operation("pay", 1), full=True))
        for uptime in range(1, 401):
            match uptime:
                case 5:
                    window.add(instance_metrics(uptime, loop_lag_max=0.7))
                case 15:
                    window.add(instance_metrics(uptime, operation("cancel", 1)))
                case _:
                    window.add(instance_metrics(uptime))

        assert window.snapshots[:3] == (
            instance_metrics(9, operation("pay", 1), full=True, loop_lag_max=0.7),
            instance_metrics(19, operation("cancel", 1)),
            instance_metrics(29),
        )
        assert uptimes(window.snapshots) == [*range(9, 100, 10), *range(100, 401)]

    def test_merges_snapshots_older_than_15_minutes_into_first_full_one(self) -> None:
        window = MetricsWindow()
        window.add(instance_metrics(0, operation("pay", 1), full=True))
        for uptime in range(1, 1001):
            window.add(instance_metrics(uptime))

        assert window.snapshots[0] == instance_metrics(99, operation("pay", 1), full=True)
        assert uptimes(window.snapshots) == [99, *range(109, 700, 10), *range(700, 1001)]

    def test_merges_all_snapshots_into_current_state(self) -> None:
        window = MetricsWindow()
        window.add(instance_metrics(0, operation("pay", 1), full=True, loop_lag_max=0.3))
        window.add(instance_metrics(1, operation("cancel", 1)))
        window.add(instance_metrics(2, operation("pay", 2)))

        assert window.current == instance_metrics(
            2,
            operation("pay", 2),
            operation("cancel", 1),
            full=True,
            loop_lag_max=0.3,
        )
