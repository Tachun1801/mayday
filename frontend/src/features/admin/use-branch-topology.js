import { useResource } from '../../shared/use-resource.js'

export function useBranchTopology(branchId) {
  const deptsState = useResource(branchId ? `/departments?branch_id=${encodeURIComponent(branchId)}` : null)
  const roomsState = useResource(branchId ? `/rooms?branch_id=${encodeURIComponent(branchId)}` : null)
  const departments = Array.isArray(deptsState.data) ? deptsState.data : []
  const rooms = Array.isArray(roomsState.data) ? roomsState.data : []
  return { departments, rooms }
}
