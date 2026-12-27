import { useEffect } from 'react'
import { useStudioStore } from '@/store'
import { EDITOR_TOOLS } from './editorTools'
import { canUseProFeature } from '@/config/entitlements'
import { getCapabilitiesSnapshot } from '@/services/auth/capabilities'
import { openEarlyAccess } from '@/features/early-access/earlyAccessState'

export function useEditorKeyboard() {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.repeat) return
      if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"],[role="dialog"]')) return
      const state = useStudioStore.getState()
      const key = event.key.toLowerCase()
      if (event.ctrlKey || event.metaKey) {
        if (key === 'z' || key === 'y') {
          event.preventDefault()
          if (key === 'y' || event.shiftKey) state.redo()
          else state.undo()
        }
        return
      }
      if (key === 'escape') { state.setPendingNote(null); state.cancelEditGroup(); state.selectEquipment(null); return }
      if (key === 'delete' || key === 'backspace') {
        if (state.selectedDrawingId) { event.preventDefault(); state.deleteSelectedDrawing() }
        else if (state.selectedEquipmentId) { event.preventDefault(); state.deleteEquipment() }
        else if (state.selectedLayerId) { event.preventDefault(); state.deleteSelectedLayer() }
        return
      }
      const tool = EDITOR_TOOLS.find((item) => item.key.toLowerCase() === key)
      if (tool) {
        event.preventDefault()
        if (tool.pro && !canUseProFeature('pressing_tools', { isAdmin: getCapabilitiesSnapshot().isAdmin })) {
          openEarlyAccess('pro_feature')
          return
        }
        state.setEditorTool(tool.id)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('keydown', handleKey)
      useStudioStore.getState().cancelEditGroup()
      useStudioStore.getState().setEditorTool('select')
    }
  }, [])
}
