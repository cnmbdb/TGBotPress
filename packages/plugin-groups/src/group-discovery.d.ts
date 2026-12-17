import type { Pool } from 'pg';
type Database = Pick<Pool, 'query' | 'connect'>;
type Chat = {
    id?: number | string;
    type?: string;
    title?: string;
    username?: string;
};
type Member = {
    status?: string;
    is_member?: boolean;
    user?: {
        id?: number | string;
    };
};
type Message = {
    chat?: Chat;
    date?: number;
    edit_date?: number;
    new_chat_title?: string;
    from?: {
        id?: number | string;
    };
};
type Update = {
    my_chat_member?: {
        chat?: Chat;
        date?: number;
        new_chat_member?: Member;
    };
    chat_member?: {
        chat?: Chat;
        date?: number;
    };
    chat_join_request?: {
        chat?: Chat;
        date?: number;
    };
    message?: Message;
    edited_message?: Message;
    callback_query?: {
        message?: Message;
    };
};
type Observation = {
    id: string;
    type: 'group' | 'supergroup';
    title: string | null;
    username: string | null;
    at: Date;
    membership: 'active' | 'inactive' | null;
    admin: 'Y' | 'N' | null;
    fromCallback: boolean;
};
export declare function classifyGroupActivity(update: Update, receivedAt: Date, botId?: string | null): Observation | null;
export declare function syncObservedTelegramGroups(pool: Database, { batchSize, shouldContinue }?: {
    batchSize?: number;
    shouldContinue?: () => boolean;
}): Promise<number>;
export {};
