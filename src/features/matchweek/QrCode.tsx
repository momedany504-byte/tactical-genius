import { useMemo } from 'react'
import qrcode from 'qrcode-generator'
import { cn } from '@/lib/cn'

const QUIET_ZONE = 4

/** Renders a crisp, offline-generated QR matrix for a validated share URL. */
export function QrCode({
  value,
  label,
  className,
}: {
  value: string
  label: string
  className?: string
}) {
  const matrix = useMemo(() => {
    const code = qrcode(0, 'M')
    code.addData(value)
    code.make()
    const count = code.getModuleCount()
    const size = count + QUIET_ZONE * 2
    const commands: string[] = []
    for (let row = 0; row < count; row += 1) {
      for (let column = 0; column < count; column += 1) {
        if (code.isDark(row, column)) {
          commands.push(`M${column + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`)
        }
      }
    }
    return { size, path: commands.join('') }
  }, [value])

  return <svg
    role="img"
    aria-label={label}
    data-qr-code=""
    viewBox={`0 0 ${matrix.size} ${matrix.size}`}
    shapeRendering="crispEdges"
    className={cn('block size-24 shrink-0 rounded-lg bg-white', className)}
  >
    <rect width={matrix.size} height={matrix.size} fill="#ffffff" />
    <path d={matrix.path} fill="#07100c" />
  </svg>
}
