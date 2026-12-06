from asyncio import create_task
from collections.abc import AsyncIterator
from socket import socket

import pytest

from fidem_dashboard.app import create_server
from fidem_dashboard.settings import Settings


@pytest.fixture
async def server_url() -> AsyncIterator[str]:
    """The base URL of the server on a random port.

    The socket listens before uvicorn starts, so the kernel queues early connections and the tests do not wait for
    the start.
    """
    server = create_server(Settings(token="secret", host="127.0.0.1", port=0))
    with socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        serving = create_task(server.serve(sockets=[listener]))
        host, port = listener.getsockname()
        yield f"http://{host}:{port}"
        server.should_exit = True
        await serving
