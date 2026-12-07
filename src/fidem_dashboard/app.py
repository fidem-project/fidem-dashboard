from copy import deepcopy
from typing import Any, Final

from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import PlainTextResponse
from starlette.routing import Route, WebSocketRoute
from uvicorn import Config, Server
from uvicorn.config import LOGGING_CONFIG

from fidem_dashboard.agent import AgentEndpoint, AgentTimeouts
from fidem_dashboard.api import ApiEndpoint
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


def create_app(*, token: str, registry: Registry, agent_timeouts: AgentTimeouts) -> Starlette:
    agents = AgentEndpoint(token=token, registry=registry, timeouts=agent_timeouts)
    api = ApiEndpoint(registry=registry)
    return Starlette(
        routes=[
            Route("/health", _health),
            WebSocketRoute("/agent", agents.serve),
            WebSocketRoute("/api", api.serve),
        ],
    )


async def _health(_request: Request) -> PlainTextResponse:
    """The probe for Docker and Kubernetes: the server is up while it answers."""
    return PlainTextResponse("ok")


def _log_config() -> dict[str, Any]:
    """The logging of uvicorn, and the server logs the same way: uvicorn configures only its own loggers."""
    config = deepcopy(LOGGING_CONFIG)
    config["loggers"]["fidem_dashboard"] = {"handlers": ["default"], "level": "INFO"}
    return config
