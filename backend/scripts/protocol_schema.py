"""Prints the JSON Schema of the models that the frontend gets from the server, `make types` turns it into TypeScript.

The root object lists every model as a property: json-schema-to-typescript declares only the types that the root
reaches, so the root type `Protocol` is the index of the models and nothing uses it.
"""

import json
import sys
from typing import Any, Final

from fidem.ext.dashboard.protocol import ErrorObject, ExecuteResult, Manifest, OperationFailure
from msgspec.json import schema_components

from fidem_dashboard.protocol import (
    GetManifestParams,
    GetMetricsParams,
    InstanceExecuteParams,
    InstanceMetrics,
    InstanceOperation,
    InstanceOperations,
    Registry,
    SubscribeParams,
)

_MODELS: Final = (
    Registry,
    SubscribeParams,
    GetManifestParams,
    GetMetricsParams,
    InstanceExecuteParams,
    InstanceMetrics,
    InstanceOperations,
    InstanceOperation,
    ExecuteResult,
    OperationFailure,
    Manifest,
    ErrorObject,
)
"""The envelopes of JSON-RPC are generic and the frontend writes them by hand: JSON Schema has no generics."""


def main() -> None:
    _, definitions = schema_components(_MODELS)
    names = [model.__name__ for model in _MODELS]
    schema = {
        "title": "Protocol",
        "type": "object",
        "properties": {name: {"$ref": f"#/$defs/{name}"} for name in names},
        "required": names,
        "additionalProperties": False,
        "$defs": {name: _close_record(definition) for name, definition in definitions.items()},
    }
    json.dump(schema, sys.stdout, indent=2)


def _close_record(definition: dict[str, Any]) -> dict[str, Any]:
    """Forbids unknown fields in a model, so that its TypeScript type has no index signature.

    An object without known fields, such as the JSON Schema of a message, stays open: it is any JSON object.
    """
    if "properties" not in definition:
        return definition
    return {**definition, "additionalProperties": False}


if __name__ == "__main__":
    main()
