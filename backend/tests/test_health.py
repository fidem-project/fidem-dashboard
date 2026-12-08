from http import HTTPStatus

from httpx import AsyncClient


async def test_answers_ok(client: AsyncClient) -> None:
    response = await client.get("/health")

    assert response.status_code == HTTPStatus.OK
    assert response.text == "ok"
