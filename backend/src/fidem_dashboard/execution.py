"""The execution of commands and queries on the instances: the server hands the request of the frontend to the agent of
the instance and gives its answer back. The agent checks the request, and the guards of the application check the
message as for any client.
"""

from asyncio import Future, get_running_loop
from collections.abc import Mapping, MutableMapping
from functools import partial
from logging import getLogger
from typing import Final

from fidem.ext.dashboard import protocol as agent_protocol
from fidem.ext.dashboard.protocol import EXECUTE, ExecuteResult, OperationFailure

from fidem_dashboard import protocol
from fidem_dashboard.jsonrpc import ConnectionEndedError, JsonRpcError, parse
from fidem_dashboard.operations import AgentLink
from fidem_dashboard.registry import Instance, Registry

__all__ = [
    "Executor",
]

_logger = getLogger(__name__)

_FRONTEND_CODES: Final[Mapping[int, int]] = {
    agent_protocol.INVALID_PARAMS: agent_protocol.INVALID_PARAMS,
    agent_protocol.INTERNAL_ERROR: protocol.INTERNAL_ERROR,
    agent_protocol.MESSAGE_NOT_FOUND: protocol.MESSAGE_NOT_FOUND,
    agent_protocol.OPERATION_FAILED: protocol.OPERATION_FAILED,
    agent_protocol.EXECUTION_NOT_ALLOWED: protocol.EXECUTION_NOT_ALLOWED,
}
"""The codes of the agent in the channel of the frontend, where the same numbers are errors of the server."""


class Executor:
    """Runs commands and queries on the connected instances."""

    def __init__(self, registry: Registry) -> None:
        self._registry: Registry = registry
        self._links: MutableMapping[Instance, AgentLink] = {}
        """The links of the open connections. The registry knows which connection of an instance is the current one."""

    def connect(self, instance: Instance, link: AgentLink) -> None:
        """Takes the connection of the instance when the registry adds it."""
        self._links[instance] = link

    def disconnect(self, instance: Instance) -> None:
        del self._links[instance]

    async def execute(self, params: protocol.InstanceExecuteParams) -> ExecuteResult:
        """Waits for the end of the operation, raises `JsonRpcError` with the answer to the frontend.

        Cancelling the wait does not stop the operation. Each execution is one line of the log, without the message,
        the inputs and the texts of errors: they may hold tokens and passwords.
        """
        request = params["execute"]
        # The answer may take hours: once the frontend leaves, only these words of the request stay in memory.
        # The frontend could break the line of the log with a name, so the names are quoted.
        subject = f"{request['name']!r} version {request['version']} on instance {params['instance']!r}"
        execution: Future[ExecuteResult] = get_running_loop().create_future()
        try:
            self._link(params).request(EXECUTE, request, partial(_finish, subject, execution))
        except JsonRpcError as error:
            _log(subject, None, _refused(error))
            raise
        return await execution

    def _link(self, params: protocol.InstanceExecuteParams) -> AgentLink:
        instance = self._registry.instance(params["instance"])
        if instance is None or instance.connected_at.isoformat() != params["connected_at"]:
            raise JsonRpcError(protocol.INSTANCE_NOT_FOUND, "Instance not found")
        return self._links[instance]


def _frontend_error(error: JsonRpcError) -> JsonRpcError:
    """The error of the agent as the frontend gets it."""
    if error.code == agent_protocol.METHOD_NOT_FOUND:
        # An agent before fidem 0.5 has no `execute`, for the frontend it is an agent that does not allow it.
        return JsonRpcError(protocol.EXECUTION_NOT_ALLOWED, "Execution not allowed")
    code = _FRONTEND_CODES.get(error.code)
    if code is None:
        return JsonRpcError(
            protocol.INTERNAL_ERROR,
            f"Internal error: the agent answered {error.code} {error.message}",
        )
    return JsonRpcError(code, error.message, error.data)


def _finish(subject: str, execution: Future[ExecuteResult], answer: object) -> None:
    """Logs the answer of the agent and gives it to the frontend, if it still waits."""
    match answer:
        case JsonRpcError(code=agent_protocol.OPERATION_FAILED) as error:
            failure = parse(EXECUTE, error.data, OperationFailure)
            _log(subject, failure["message_id"], f"failed with {failure['type']}")
            outcome = _frontend_error(error)
        case JsonRpcError() as error:
            outcome = _frontend_error(error)
            _log(subject, None, _refused(outcome))
        case ConnectionEndedError():
            _log(subject, None, "the instance disconnected, the outcome is unknown")
            outcome = JsonRpcError(
                protocol.EXECUTION_OUTCOME_UNKNOWN,
                "Execution outcome unknown: the instance disconnected before the answer",
            )
        case _:
            outcome = parse(EXECUTE, answer, ExecuteResult)
            _log(subject, outcome["message_id"], "succeeded")
    if execution.done():
        # The frontend has left.
        return
    if isinstance(outcome, JsonRpcError):
        execution.set_exception(outcome)
    else:
        execution.set_result(outcome)


def _refused(error: JsonRpcError) -> str:
    return f"refused with the error {error.code}"


def _log(subject: str, message_id: str | None, outcome: str) -> None:
    _logger.info("Execution of %s, message id %s: %s", subject, message_id, outcome)
