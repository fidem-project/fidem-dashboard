from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import PlainTextResponse
from starlette.routing import Route
from uvicorn import Config, Server

from fidem_dashboard.settings import Settings

__all__ = [
    "create_app",
    "create_server",
]


def create_server(settings: Settings) -> Server:
    """The server as the image runs it, the tests start the same one."""
    return Server(Config(create_app(), host=settings.host, port=settings.port))


def create_app() -> Starlette:
    return Starlette(routes=[Route("/health", _health)])


async def _health(_request: Request) -> PlainTextResponse:
    """The probe for Docker and Kubernetes: the server is up while it answers."""
    return PlainTextResponse("ok")
