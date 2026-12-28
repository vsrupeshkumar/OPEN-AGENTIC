/** What a website action is made of. Imports nothing, so that a small site can use it without the rest. */
export type Json = Record<string, unknown>;

export interface ActionDefinition {
  name: string;
  description: string;
  effect: 'read' | 'write' | 'irreversible';
  inputSchema: Json;
  availability?: 'bridge';
  callerOrigins?: string[];
  execute: (args: never) => unknown;
}
export interface ActionRegistryFacade {
  register(definition: ActionDefinition): unknown;
}

export const object = (properties: Json, required: string[] = []): Json => ({
  type: 'object',
  additionalProperties: false,
  properties,
  ...(required.length ? { required } : {}),
});
export const text = (description: string, maxLength: number): Json => ({
  type: 'string',
  maxLength,
  description,
});
