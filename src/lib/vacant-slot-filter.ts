// キャスト向け空き枠一覧のエリア・ルーム絞り込み（表示条件のみ。権限・申請可否には影響しない）。
// base-ui SelectはvalueにUUIDと衝突しない特別な文字列を使う必要があるため、「すべて」「未設定」を定数化する。
export const FILTER_ALL = 'all'
export const FILTER_UNASSIGNED = 'unassigned'

export interface FilterableSlot {
  area_id: string | null
  room_id: string | null
}
export interface RoomOption {
  id: string
  area_id: string | null
}

export function showsAreaFilter(locationMode: string): boolean {
  return locationMode === 'area_only' || locationMode === 'area_and_room'
}
export function showsRoomFilter(locationMode: string): boolean {
  return locationMode === 'room' || locationMode === 'area_and_room'
}

/** area_and_roomのとき、選択中のエリアに属するルームだけに絞った選択肢を返す（他モードや「すべて」選択時は全ルーム） */
export function roomOptionsForFilter<T extends RoomOption>(rooms: T[], locationMode: string, filterAreaId: string): T[] {
  if (locationMode !== 'area_and_room' || filterAreaId === FILTER_ALL) return rooms
  return rooms.filter(r => (filterAreaId === FILTER_UNASSIGNED ? r.area_id === null : r.area_id === filterAreaId))
}

/**
 * エリアの絞り込みを変更したとき、現在選択中のルームが新しいエリアに属さなくなる場合は「すべて」に戻す。
 * （area_and_room以外では常にそのまま維持する）
 */
export function nextRoomFilterOnAreaChange(rooms: RoomOption[], locationMode: string, newAreaId: string, currentRoomId: string): string {
  if (locationMode !== 'area_and_room' || currentRoomId === FILTER_ALL) return currentRoomId
  if (newAreaId === FILTER_ALL) return currentRoomId
  const stillValid = rooms.some(r => r.id === currentRoomId && (newAreaId === FILTER_UNASSIGNED ? r.area_id === null : r.area_id === newAreaId))
  return stillValid ? currentRoomId : FILTER_ALL
}

export function matchesVacantSlotFilter(
  slot: FilterableSlot,
  locationMode: string,
  filterAreaId: string,
  filterRoomId: string
): boolean {
  if (showsAreaFilter(locationMode) && filterAreaId !== FILTER_ALL) {
    if (filterAreaId === FILTER_UNASSIGNED ? slot.area_id !== null : slot.area_id !== filterAreaId) return false
  }
  if (showsRoomFilter(locationMode) && filterRoomId !== FILTER_ALL) {
    if (filterRoomId === FILTER_UNASSIGNED ? slot.room_id !== null : slot.room_id !== filterRoomId) return false
  }
  return true
}
