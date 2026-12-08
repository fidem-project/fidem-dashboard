from datetime import UTC, datetime

from fidem_dashboard.registry import Instance, Registry
from tests.agents import (
    APPLICATION,
    EMPTY_MANIFEST,
    ROLE,
    VERSION,
    application,
    instance_id,
    manifest,
    manifest_hash,
    one_instance,
    ping,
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
    old = make_instance(role="worker")
    new = make_instance(role=ROLE)
    registry.add(old, EMPTY_MANIFEST)
    registry.add(new, EMPTY_MANIFEST)

    registry.remove(old)

    assert registry.snapshot() == snapshot(
        application(APPLICATION, version(VERSION, role(ROLE, manifest("fake-hash", "fake:1")))),
    )


def make_instance(*, role: str) -> Instance:
    return Instance(
        id="fake:1",
        application=APPLICATION,
        version=VERSION,
        role=role,
        manifest_hash="fake-hash",
        connected_at=datetime.now(UTC),
    )
