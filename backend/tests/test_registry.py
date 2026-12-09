from fidem_dashboard import protocol
from fidem_dashboard.registry import Registry
from tests.agents import (
    APPLICATION,
    EMPTY_MANIFEST,
    FAKE_INSTANCE,
    ROLE,
    VERSION,
    application,
    fake_instance,
    instance_id,
    instance_metrics,
    manifest,
    manifest_hash,
    metrics,
    one_instance,
    ping,
    received_at,
    role,
    snapshot,
    version,
)
from tests.conftest import RunAgent, WaitForRegistry


async def test_groups_instances_of_role_by_manifest_largest_group_first(
    run_agent: RunAgent,
    wait_for_registry: WaitForRegistry,
) -> None:
    async with (
        run_agent(pid=1, definitions=[ping]) as with_ping,
        run_agent(pid=2) as plain,
        run_agent(pid=3),
    ):
        await wait_for_registry(
            snapshot(
                application(
                    APPLICATION,
                    version(
                        VERSION,
                        role(
                            ROLE,
                            manifest(manifest_hash(plain), instance_id(2), instance_id(3)),
                            manifest(manifest_hash(with_ping), instance_id(1)),
                        ),
                    ),
                ),
            ),
        )


async def test_shows_versions_and_roles_side_by_side(
    run_agent: RunAgent,
    wait_for_registry: WaitForRegistry,
) -> None:
    async with (
        run_agent(pid=1, version="2.0.0") as new,
        run_agent(pid=2, role="worker") as worker,
        run_agent(pid=3) as web,
    ):
        await wait_for_registry(
            snapshot(
                application(
                    APPLICATION,
                    version(
                        VERSION,
                        role(ROLE, manifest(manifest_hash(web), instance_id(3))),
                        role("worker", manifest(manifest_hash(worker), instance_id(2))),
                    ),
                    version("2.0.0", role(ROLE, manifest(manifest_hash(new), instance_id(1)))),
                ),
            ),
        )


async def test_removes_disconnected_instance_with_its_role_version_application_and_manifest(
    run_agent: RunAgent,
    registry: Registry,
    wait_for_registry: WaitForRegistry,
) -> None:
    async with run_agent(pid=1) as fidem:
        await wait_for_registry(one_instance(fidem, pid=1))

    await wait_for_registry(snapshot())
    assert registry.manifest(manifest_hash(fidem)) is None


async def test_keeps_manifest_while_instance_of_other_version_runs_it(
    run_agent: RunAgent,
    registry: Registry,
    wait_for_registry: WaitForRegistry,
) -> None:
    async with run_agent(pid=1, version="2.0.0") as new:
        async with run_agent(pid=2):
            await wait_for_registry(
                snapshot(
                    application(
                        APPLICATION,
                        version(VERSION, role(ROLE, manifest(manifest_hash(new), instance_id(2)))),
                        version("2.0.0", role(ROLE, manifest(manifest_hash(new), instance_id(1)))),
                    ),
                ),
            )

        await wait_for_registry(
            snapshot(
                application(APPLICATION, version("2.0.0", role(ROLE, manifest(manifest_hash(new), instance_id(1)))))
            ),
        )
        assert registry.manifest(manifest_hash(new)) is not None


def test_keeps_new_instance_when_replaced_one_is_removed(registry: Registry) -> None:
    old = fake_instance(role="worker")
    new = fake_instance()
    registry.add(old, EMPTY_MANIFEST)
    registry.add(new, EMPTY_MANIFEST)

    registry.remove(old)

    assert registry.snapshot() == snapshot(
        application(APPLICATION, version(VERSION, role(ROLE, manifest("fake-hash", FAKE_INSTANCE)))),
    )


def test_drops_metrics_of_removed_instance(registry: Registry) -> None:
    instance = fake_instance()
    registry.add(instance, EMPTY_MANIFEST)
    registry.add_metrics(instance, metrics(1, full=True), received_at=received_at(1))

    registry.remove(instance)

    assert (registry.metrics_window(FAKE_INSTANCE), registry.current_metrics(FAKE_INSTANCE)) == (None, None)


def test_starts_new_window_for_new_connection_and_skips_metrics_of_replaced_one(registry: Registry) -> None:
    received: list[protocol.InstanceMetrics] = []
    registry.subscribe_metrics(FAKE_INSTANCE, received.append)
    old = fake_instance()
    new = fake_instance()
    registry.add(old, EMPTY_MANIFEST)
    registry.add_metrics(old, metrics(1, full=True), received_at=received_at(1))
    registry.add(new, EMPTY_MANIFEST)

    registry.add_metrics(old, metrics(2), received_at=received_at(2))

    assert registry.metrics_window(FAKE_INSTANCE) == ()
    assert received == [instance_metrics(1, full=True)]
