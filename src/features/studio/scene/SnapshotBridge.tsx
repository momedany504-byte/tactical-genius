import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'

/** A synchronous render allows immediate canvas capture without preserving every frame's buffer. */
export function SnapshotBridge() {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    const render = () => gl.render(scene, camera)
    gl.domElement.addEventListener('tg-snapshot', render)
    return () => gl.domElement.removeEventListener('tg-snapshot', render)
  }, [gl, scene, camera])
  return null
}
