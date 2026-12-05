export type TransitPluginConfigType = 'command' | 'keyboard' | 'keyreply'
export declare function transitPluginConfigTargets(type: TransitPluginConfigType, config?: { command?: string; keyboard_name?: string; monitor_word?: string; opt_type?: number; reply_content?: string }): string[]
export declare function renderTransitSharedReply(content: string, enabled: boolean): string
export declare function filterTransitReplyMarkup(markup: unknown, enabled: boolean): unknown
