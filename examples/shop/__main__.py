"""Runs the shop with the dashboard agent and the load on it until Ctrl+C."""

from asyncio import run
from contextlib import suppress
from logging import INFO, basicConfig
from os import environ

from fidem.ext.dashboard.agent import DashboardAgent

from examples.shop.application import create_fidem
from examples.shop.load import run_load


async def _main() -> None:
    # `Fidem.serve` would enter the shop itself and not tell when the load may start, so the shop is entered here.
    # The shop is a stand for the dashboard on the machine of a developer, so it always allows the execution.
    agent = DashboardAgent(url=environ["DASHBOARD_URL"], token=environ["DASHBOARD_TOKEN"], allow_execute=True)
    async with create_fidem(agent=agent) as fidem:
        await run_load(fidem)


if __name__ == "__main__":
    # fidem only writes to its loggers, the application sets their format and level.
    basicConfig(level=INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    # Ctrl+C cancels the load, and the shop stops on the way out.
    with suppress(KeyboardInterrupt):
        run(_main())
