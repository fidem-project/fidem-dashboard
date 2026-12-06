from os import environ

from fidem_dashboard.app import create_server
from fidem_dashboard.settings import Settings, SettingsError


def main() -> None:
    try:
        settings = Settings.from_env(environ)
    except SettingsError as error:
        # One line instead of a traceback: the person who started the server fixes the environment, not the code.
        raise SystemExit(str(error)) from None
    create_server(settings).run()


if __name__ == "__main__":
    main()
