from http import HTTPStatus

from httpx import AsyncClient


async def test_answers_ok(server_url: str) -> None:
    async with AsyncClient(base_url=server_url) as client:
        response = await client.get("/health")

    assert response.status_code == HTTPStatus.OK
    assert response.text == "ok"
