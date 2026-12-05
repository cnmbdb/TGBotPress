export type DisabledUpdateResponse = {
  text?: string
  showAlert?: boolean
  removeInlineKeyboard?: boolean
  removeReplyKeyboard?: boolean
}
export declare function matchesDisabledUpdate(update: Record<string, unknown>): boolean
export declare function disabledUpdateResponse(update: Record<string, unknown>): DisabledUpdateResponse | null
