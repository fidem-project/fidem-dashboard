import pytest

from fidem_dashboard.settings import Settings, SettingsError


@pytest.mark.parametrize(
    argnames="environ",
    argvalues=[
        pytest.param({"FIDEM_DASHBOARD_TOKEN": "secret"}, id="unset"),
        pytest.param(
            {"FIDEM_DASHBOARD_TOKEN": "secret", "FIDEM_DASHBOARD_HOST": "", "FIDEM_DASHBOARD_PORT": ""},
            id="empty",
        ),
    ],
)
def test_defaults_to_all_interfaces_and_port_8000(environ: dict[str, str]) -> None:
    settings = Settings.from_env(environ)

    assert settings == Settings(token="secret", host="0.0.0.0", port=8000)


def test_reads_host_and_port() -> None:
    settings = Settings.from_env(
        {
            "FIDEM_DASHBOARD_TOKEN": "secret",
            "FIDEM_DASHBOARD_HOST": "127.0.0.1",
            "FIDEM_DASHBOARD_PORT": "8001",
        },
    )

    assert settings == Settings(token="secret", host="127.0.0.1", port=8001)


def test_hides_token_in_repr() -> None:
    settings = Settings(token="secret", host="0.0.0.0", port=8000)

    assert "secret" not in repr(settings)


@pytest.mark.parametrize(
    argnames="environ",
    argvalues=[
        pytest.param({}, id="unset"),
        pytest.param({"FIDEM_DASHBOARD_TOKEN": ""}, id="empty"),
    ],
)
def test_requires_token(environ: dict[str, str]) -> None:
    with pytest.raises(SettingsError, match=r"^FIDEM_DASHBOARD_TOKEN is not set$"):
        Settings.from_env(environ)


@pytest.mark.parametrize(
    argnames="port",
    argvalues=[
        pytest.param("http", id="not-a-number"),
        pytest.param("0", id="zero"),
        pytest.param("65536", id="above-range"),
    ],
)
def test_rejects_invalid_port(port: str) -> None:
    with pytest.raises(
        SettingsError, match=rf"^FIDEM_DASHBOARD_PORT must be an integer from 1 to 65535, got '{port}'$"
    ):
        Settings.from_env({"FIDEM_DASHBOARD_TOKEN": "secret", "FIDEM_DASHBOARD_PORT": port})
