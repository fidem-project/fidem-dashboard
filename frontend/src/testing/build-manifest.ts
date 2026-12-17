import type {
  Command,
  Dependency,
  Effect,
  Event,
  EventHandler,
  Function as ManifestFunction,
  Guard,
  Input,
  Manifest,
  Query,
} from "@/protocol.gen";

/** A manifest that declares only what the test gives. */
export function buildManifest(declarations: Partial<Manifest> = {}): Manifest {
  return {
    commands: [],
    queries: [],
    events: [],
    effects: [],
    guards: [],
    inputs: [],
    message_middlewares: [],
    effect_middlewares: [],
    dependencies: [],
    ...declarations,
  };
}

export function buildFunction(path: string, fields: Partial<ManifestFunction> = {}): ManifestFunction {
  return { path, doc: null, arguments: [], ...fields };
}

export function buildCommand(name: string, fields: Partial<Command> = {}): Command {
  return {
    name,
    doc: null,
    type: `wallets.domain.${name}`,
    version: 1,
    kind: "atomic",
    handler: buildFunction(`wallets.logic.${name}`),
    middlewares: [],
    guards: [],
    inputs: [],
    events: [],
    schema: {},
    schema_error: null,
    result: "None",
    result_schema: {},
    result_schema_error: null,
    ...fields,
  };
}

export function buildQuery(name: string, fields: Partial<Query> = {}): Query {
  return {
    name,
    doc: null,
    type: `wallets.domain.${name}`,
    version: 1,
    handler: buildFunction(`wallets.logic.${name}`),
    middlewares: [],
    guards: [],
    inputs: [],
    schema: {},
    schema_error: null,
    result: "None",
    result_schema: {},
    result_schema_error: null,
    ...fields,
  };
}

export function buildEffect(name: string, fields: Partial<Effect> = {}): Effect {
  return {
    name,
    doc: null,
    type: `wallets.effects.${name}`,
    version: 1,
    category: "Effect",
    handler: buildFunction(`wallets.effects.${name}`),
    middlewares: [],
    ...fields,
  };
}

export function buildGuard(name: string, fields: Partial<Guard> = {}): Guard {
  return { name, type: "str", function: buildFunction(`wallets.logic.${name}`), ...fields };
}

export function buildInput(name: string, fields: Partial<Input> = {}): Input {
  return { name, type: "str", doc: null, schema: {}, schema_error: null, ...fields };
}

export function buildDependency(name: string, fields: Partial<Dependency> = {}): Dependency {
  return {
    name,
    type: `wallets.${name}`,
    lifetime: "application",
    factory: buildFunction(`wallets.application.${name}`),
    ...fields,
  };
}

export function buildEvent(name: string, fields: Partial<Event> = {}): Event {
  return {
    name,
    doc: null,
    type: `wallets.domain.${name}`,
    version: 1,
    schema: {},
    schema_error: null,
    handlers: [],
    ...fields,
  };
}

export function buildEventHandler(name: string, fields: Partial<EventHandler> = {}): EventHandler {
  return {
    name,
    kind: "atomic",
    handler: buildFunction(`wallets.logic.${name}`),
    middlewares: [],
    guards: [],
    inputs: [],
    events: [],
    ...fields,
  };
}
