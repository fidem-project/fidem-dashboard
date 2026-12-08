from pathlib import Path

import pytest

from fidem_dashboard.settings import Settings, SettingsError


@pytest.mark.parametrize(
    argnames="environ",
    argvalues=[
        pytest.param({"FIDEM_DASHBOARD_TOKEN": "secret"}, id="unset"),
        pytest.param(
            {
                "FIDEM_DASHBOARD_TOKEN": "secret",
                "FIDEM_DASHBOARD_HOST": "",
                "FIDEM_DASHBOARD_PORT": "",
                "FIDEM_DASHBOARD_STATIC_DIR": "",
            },
            id="empty",
        ),
    ],
)
def test_defaults_to_all_interfaces_port_8000_and_no_frontend(environ: dict[str, str]) -> None:
    settings = Settings.from_env(environ)

    assert settings == Settings(token="secret", host="0.0.0.0", port=8000, static_dir=None)


def test_reads_host_port_and_static_dir(tmp_path: Path) -> None:
    (tmp_path / "index.html").write_text("<!doctype html>")

    settings = Settings.from_env(
        {
            "FIDEM_DASHBOARD_TOKEN": "secret",
            "FIDEM_DASHBOARD_HOST": "127.0.0.1",
            "FIDEM_DASHBOARD_PORT": "8001",
            "FIDEM_DASHBOARD_STATIC_DIR": str(tmp_path),
        },
    )

    assert settings == Settings(token="secret", host="127.0.0.1", port=8001, static_dir=tmp_path)


def test_hides_token_in_repr() -> None:
    settings = Settings(token="secret", host="0.0.0.0", port=8000, static_dir=None)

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


@pytest.mark.parametrize(
    argnames="subpath",
    argvalues=[
        pytest.param("", id="without-index"),
        pytest.param("missing", id="missing"),
    ],
)
def test_rejects_static_dir_without_index(tmp_path: Path, subpath: str) -> None:
    static_dir = str(tmp_path / subpath)

    with pytest.raises(SettingsError) as error_info:
        Settings.from_env({"FIDEM_DASHBOARD_TOKEN": "secret", "FIDEM_DASHBOARD_STATIC_DIR": static_dir})

    assert (
        str(error_info.value) == f"FIDEM_DASHBOARD_STATIC_DIR must be a directory with index.html, got {static_dir!r}"
    )
