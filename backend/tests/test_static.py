from http import HTTPStatus
from pathlib import Path

import pytest
from httpx import AsyncClient

INDEX = "<!doctype html><title>dashboard</title>"
ASSET = "console.log('dashboard')"


@pytest.fixture
def static_dir(tmp_path: Path) -> Path:
    """A build of the frontend: index.html and an asset with a hash in its name, as Vite names them."""
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text(INDEX)
    (tmp_path / "assets" / "index-BhXPI_N7.js").write_text(ASSET)
    return tmp_path


@pytest.mark.parametrize(
    argnames="path",
    argvalues=[
        pytest.param("/", id="root"),
        pytest.param("/apps/wallets/1.0.0/web", id="route-of-frontend"),
        pytest.param("/favicon.ico", id="file-outside-assets"),
    ],
)
async def test_serves_index_on_any_path(client: AsyncClient, path: str) -> None:
    response = await client.get(path)

    assert response.status_code == HTTPStatus.OK
    assert response.text == INDEX
    assert response.headers["Content-Type"] == "text/html; charset=utf-8"
    assert response.headers["Cache-Control"] == "no-cache"


async def test_answers_head_with_index_headers(client: AsyncClient) -> None:
    response = await client.head("/apps")

    assert response.status_code == HTTPStatus.OK
    assert response.headers["Content-Length"] == str(len(INDEX))
    assert not response.content


async def test_serves_asset_cached_forever(client: AsyncClient) -> None:
    response = await client.get("/assets/index-BhXPI_N7.js")

    assert response.status_code == HTTPStatus.OK
    assert response.text == ASSET
    assert response.headers["Cache-Control"] == "public, max-age=31536000, immutable"


async def test_answers_not_found_on_missing_asset(client: AsyncClient) -> None:
    """A missing asset gets 404 and not index.html, otherwise the browser would run HTML as JS."""
    response = await client.get("/assets/index-old.js")

    assert response.status_code == HTTPStatus.NOT_FOUND


@pytest.mark.parametrize(
    argnames="path",
    argvalues=[
        pytest.param("/agent", id="agent"),
        pytest.param("/api", id="api"),
    ],
)
async def test_answers_not_found_on_websocket_path(client: AsyncClient, path: str) -> None:
    response = await client.get(path)

    assert response.status_code == HTTPStatus.NOT_FOUND


@pytest.mark.parametrize(
    argnames="path",
    argvalues=[
        pytest.param("/", id="index"),
        pytest.param("/assets/index-BhXPI_N7.js", id="asset"),
    ],
)
async def test_rejects_post(client: AsyncClient, path: str) -> None:
    response = await client.post(path)

    assert response.status_code == HTTPStatus.METHOD_NOT_ALLOWED


@pytest.mark.parametrize(argnames="static_dir", argvalues=[None])
async def test_does_not_serve_frontend_without_static_dir(client: AsyncClient) -> None:
    response = await client.get("/")

    assert response.status_code == HTTPStatus.NOT_FOUND
