import { Suspense, lazy } from 'react'
import type { StudioCanvasProps } from '@/features/studio/scene/StudioCanvas'

const LazyStudioCanvas = lazy(() =>
  import('@/features/studio/scene/StudioCanvas').then((module) => ({ default: module.default })),
)

/** Public share pages load the WebGL board only once the snapshot request succeeds. */
export function StudioCanvas(props: StudioCanvasProps) {
  return (
    <Suspense fallback={<div role="status" className="grid h-full place-items-center bg-[#07100c] text-[12px] text-ink-subtle">Building the 3D pitch…</div>}>
      <LazyStudioCanvas {...props} />
    </Suspense>
  )
}
