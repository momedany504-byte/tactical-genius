/**
 * Shared marker for the football's invisible drag handle. R3F dispatches
 * pointer events nearest-first, so token hit cylinders can otherwise swallow a
 * pointer-down aimed at an attached ball. Tokens check the full intersection
 * list for this marker and yield to the ball before stopping propagation.
 */
export const BALL_HIT_PRIORITY_KEY = 'tacticalGeniusBallHitPriority'

interface IntersectionLike {
  object?: {
    userData?: Record<string, unknown>
  }
}

export function hasBallHitPriority(intersections: readonly IntersectionLike[] | undefined): boolean {
  return Boolean(intersections?.some(({ object }) => object?.userData?.[BALL_HIT_PRIORITY_KEY] === true))
}
