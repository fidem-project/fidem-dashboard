/** The JSON-RPC errors of the server that the frontend tells apart, by the names the server gives them. */

/** `get_manifest` of a hash no instance has. */
export const MANIFEST_NOT_FOUND = -32001;
/** An instance the registry does not have: `get_metrics` and `subscribe` to an operation. */
export const INSTANCE_NOT_FOUND = -32002;
/** `subscribe` to an operation the instance no longer keeps, or of another connection of it. */
export const OPERATION_NOT_FOUND = -32003;
