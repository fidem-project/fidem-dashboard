from os import environ

from fidem_dashboard.agent import AgentTimeouts
from fidem_dashboard.app import create_app, create_server
from fidem_dashboard.operations import OperationsHub
from fidem_dashboard.registry import Registry
from fidem_dashboard.settings import Settings, SettingsError


def main() -> None:
    try:
        settings = Settings.from_env(environ)
    except SettingsError as error:
        # One line instead of a traceback: the person who started the server fixes the environment, not the code.
        raise SystemExit(str(error)) from None
    app = create_app(
        token=settings.token,
        registry=Registry(),
        operations=OperationsHub(),
        agent_timeouts=AgentTimeouts(),
        static_dir=settings.static_dir,
    )
    create_server(app, host=settings.host, port=settings.port).run()


if __name__ == "__main__":
    main()
