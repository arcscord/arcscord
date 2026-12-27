/** Tuple of one to `Max` elements. */
export type UpTo<Item, Max extends number, Items extends readonly Item[] = [Item]>
  = Items["length"] extends Max ? Items : Items | UpTo<Item, Max, [...Items, Item]>;

/**
 * Resolves `helper({ [key]: entries })`, `helper(...entries)`, and `helper({ id }, ...entries)`
 * to component data. The result is not validated.
 */
export function resolveListArguments(key: "groups" | "items", first: unknown, rest: readonly unknown[]): Readonly<Record<string, unknown>> {
  if (typeof first === "object" && first !== null) {
    if (key in first && rest.length === 0) {
      return { ...first };
    }
    if (Object.keys(first).every(field => field === "id")) {
      return { ...first, [key]: rest };
    }
  }
  return { [key]: [first, ...rest] };
}
