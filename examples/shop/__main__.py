"""Runs the shop with the dashboard agent until SIGINT or SIGTERM."""

from asyncio import run
from logging import INFO, basicConfig
from os import environ

from fidem.ext.dashboard.agent import DashboardAgent

from examples.shop.application import create_fidem

if __name__ == "__main__":
    # fidem only writes to its loggers, the application sets their format and level.
    basicConfig(level=INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    agent = DashboardAgent(url=environ["DASHBOARD_URL"], token=environ["DASHBOARD_TOKEN"])
    run(create_fidem(agent=agent).serve())
