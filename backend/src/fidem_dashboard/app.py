from copy import deepcopy
from http import HTTPStatus
from pathlib import Path
from typing import Any, Final, override

from starlette.applications import Starlette
from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.responses import FileResponse, PlainTextResponse, Response
from starlette.routing import BaseRoute, Mount, Route, WebSocketRoute
from starlette.staticfiles import StaticFiles
from starlette.types import Scope
from uvicorn import Config, Server
from uvicorn.config import LOGGING_CONFIG

from fidem_dashboard.agent import AgentEndpoint, AgentTimeouts
from fidem_dashboard.api import ApiEndpoint
from fidem_dashboard.execution import Executor
from fidem_dashboard.operations import OperationsHub
from fidem_dashboard.registry import Registry

__all__ = [
    "create_app",
    "create_server",
]

_MAX_MESSAGE_SIZE: Final = 16 * 1024 * 1024
_PING_INTERVAL: Final = 20.0
_PING_TIMEOUT: Final = 20.0


def create_server(app: Starlette, *, host: str, port: int) -> Server:
    """The server as the image runs it, the tests start the same one.

    The WebSocket settings repeat the defaults of uvicorn, so that a change of the defaults does not change them.
    """
    return Server(
        Config(
            app,
            host=host,
            port=port,
            ws="websockets-sansio",
            ws_max_size=_MAX_MESSAGE_SIZE,
            ws_per_message_deflate=True,
            ws_ping_interval=_PING_INTERVAL,
            ws_ping_timeout=_PING_TIMEOUT,
            log_config=_log_config(),
        ),
    )


def create_app(
    *,
    token: str,
    registry: Registry,
    operations: OperationsHub,
    agent_timeouts: AgentTimeouts,
    static_dir: Path | None,
) -> Starlette:
    executor = Executor(registry)
    agents = AgentEndpoint(
        token=token,
        registry=registry,
        operations=operations,
        executor=executor,
        timeouts=agent_timeouts,
    )
    api = ApiEndpoint(registry=registry, operations=operations, executor=executor)
    routes: list[BaseRoute] = [
        Route("/health", _health),
        WebSocketRoute("/agent", agents.serve),
        WebSocketRoute("/api", api.serve),
    ]
    if static_dir is not None:
        # A WebSocket route does not match plain HTTP, and its address is not a route of the frontend.
        routes += [Route(route.path, _not_found) for route in routes if isinstance(route, WebSocketRoute)]
        routes += _frontend_routes(static_dir)
    return Starlette(routes=routes)


async def _health(_request: Request) -> PlainTextResponse:
    """The probe for Docker and Kubernetes: the server is up while it answers."""
    return PlainTextResponse("ok")


def _frontend_routes(static_dir: Path) -> list[BaseRoute]:
    """The files of the build under `/assets/`, and `index.html` on any other path.

    A route of the frontend opens by a direct link, because the server answers it with `index.html`.
    """
    index = static_dir / "index.html"

    async def serve_index(_request: Request) -> Response:
        # After a deploy the browser checks index.html again and so loads the new assets.
        return FileResponse(index, headers={"Cache-Control": "no-cache"})

    return [
        Mount("/assets", app=_Assets(directory=static_dir / "assets")),
        Route("/{path:path}", serve_index),
    ]


async def _not_found(_request: Request) -> Response:
    raise HTTPException(HTTPStatus.NOT_FOUND)


class _Assets(StaticFiles):
    """Vite puts a hash of the content into the name of every asset, so the browser keeps an asset forever."""

    @override
    async def get_response(self, path: str, scope: Scope) -> Response:
        response = await super().get_response(path, scope)
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


def _log_config() -> dict[str, Any]:
    """The logging of uvicorn, and the server logs the same way: uvicorn configures only its own loggers."""
    config = deepcopy(LOGGING_CONFIG)
    config["loggers"]["fidem_dashboard"] = {"handlers": ["default"], "level": "INFO"}
    return config
