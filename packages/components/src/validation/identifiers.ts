import { rootContext, validationFailure } from "./context";

/** Paths of the ids and custom ids already found in one message or modal. */
export type UsedIdentifiers = {
  readonly ids: Map<number, string>;
  readonly customIds: Map<string, string>;
};

export function createUsedIdentifiers(): UsedIdentifiers {
  return { ids: new Map(), customIds: new Map() };
}

/** Records the identifiers of one component and rejects those already used. Discord replaces the id 0. */
export function registerIdentifiers(
  component: { readonly type: number; readonly id?: number; readonly custom_id?: string },
  path: string,
  used: UsedIdentifiers,
): void {
  if (component.id !== undefined && component.id !== 0) {
    const existing = used.ids.get(component.id);
    if (existing !== undefined) {
      validationFailure(
        rootContext(`${path}.id`),
        "unique-component-id",
        `${path}.id duplicates the component id at ${existing}`,
        component.type,
        { id: component.id, firstPath: existing },
      );
    }
    used.ids.set(component.id, `${path}.id`);
  }
  if (component.custom_id !== undefined) {
    const existing = used.customIds.get(component.custom_id);
    if (existing !== undefined) {
      validationFailure(
        rootContext(`${path}.customId`),
        "unique-custom-id",
        `${path}.customId duplicates the custom id at ${existing}`,
        component.type,
        { firstPath: existing },
      );
    }
    used.customIds.set(component.custom_id, `${path}.customId`);
  }
}
