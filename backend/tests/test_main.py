import pytest

from fidem_dashboard.__main__ import main


def test_exits_with_reason_without_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("FIDEM_DASHBOARD_TOKEN", raising=False)

    with pytest.raises(SystemExit) as exit_info:
        main()

    # A string code prints to stderr and exits with status 1.
    assert exit_info.value.code == "FIDEM_DASHBOARD_TOKEN is not set"
