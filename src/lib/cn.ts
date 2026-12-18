export type ClassValue = string | false | null | undefined

/** Joins truthy class names without pulling in a utility dependency. */
export function cn(...values: ClassValue[]): string {
  return values.filter(Boolean).join(' ')
}
