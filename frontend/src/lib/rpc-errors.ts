/** The JSON-RPC errors of the server that the frontend tells apart, by the names the server gives them. */

/** `get_manifest` of a hash no instance has. */
export const MANIFEST_NOT_FOUND = -32001;
/** An instance the registry does not have: `get_metrics`, `execute` and `subscribe` to an operation. */
export const INSTANCE_NOT_FOUND = -32002;
/** `subscribe` to an operation the instance no longer keeps, or of another connection of it. */
export const OPERATION_NOT_FOUND = -32003;
/** `execute` of a command or a query the instance does not have. */
export const MESSAGE_NOT_FOUND = -32004;
/** The executed operation raised an exception, the data is `OperationFailure`. */
export const OPERATION_FAILED = -32005;
/** `execute` on an instance whose agent does not allow it. */
export const EXECUTION_NOT_ALLOWED = -32006;
/** The server or the agent refused the params of the request. */
export const INVALID_PARAMS = -32602;
