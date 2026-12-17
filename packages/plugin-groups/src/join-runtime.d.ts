import type { Pool } from 'pg';
type Database = Pick<Pool, 'query' | 'connect'>;
type AnalyzeMessage = (message: Record<string, any>, keywords: string[], blockForwarded: boolean, threshold: number) => {
    isAd: boolean;
    score: number;
    reasons: string[];
    preview: string;
};
type JoinHost = {
    db: Database;
    analyzeMessage: AnalyzeMessage;
    estimateTelegramAccountAgeSeconds: (id: number) => number | null;
};
type Chat = {
    id?: number | string;
};
type Member = {
    id?: number | string;
    is_bot?: boolean;
    first_name?: string;
    last_name?: string;
    username?: string;
    bio?: string;
};
type Update = {
    update_id?: number;
    chat_join_request?: {
        date?: number;
        chat?: Chat;
        from?: Member;
        user_chat_id?: number | string;
        bio?: string;
    };
    chat_member?: {
        date?: number;
        chat?: Chat;
        old_chat_member?: {
            status?: string;
        };
        new_chat_member?: {
            status?: string;
            user?: Member;
        };
        via_join_request?: boolean;
    };
    message?: {
        date?: number;
        chat?: Chat;
        from?: Member;
        text?: string;
        new_chat_member?: Member;
        new_chat_members?: Member[];
    };
};
type JoinSource = 'request' | 'member' | 'service';
type JoinEvent = {
    chatId: string;
    userId: string;
    displayName: string;
    username: string;
    member: Member;
    kind: 'join_request' | 'join_member';
    userChatId: string | null;
};
type Logger = Pick<Console, 'error'>;
declare function joinEventIdentity(update: Update): {
    id: number;
    time: Date;
    source: JoinSource;
} | null;
export declare function isSameTelegramAdmission(pool: Pick<Database, 'query'>, botRid: number, event: Pick<JoinEvent, 'chatId' | 'userId'>, identity: NonNullable<ReturnType<typeof joinEventIdentity>>): Promise<boolean>;
export declare function classifyTelegramJoinUpdate(update: Update): JoinEvent[];
export declare function multiplyRate(value: string, multiplier: bigint): string;
export declare function joinPrivateToken(botToken: string, botRid: number, rid: string): string;
export declare function sendJoinPrivatePrompt(pool: Database, fetcher: typeof fetch, botRid: number, botToken: string, rid: string, userId: string): Promise<boolean>;
export declare function respondToJoinButton(pool: Pick<Database, 'query'>, fetcher: typeof fetch, botRid: number, callback: {
    id?: string | number;
    data?: string;
    from?: Member;
    message?: {
        chat?: Chat & {
            type?: string;
        };
        message_id?: number | string;
    };
}): Promise<void>;
export declare function sendVerifiedJoinNotification(options: {
    pool: Database;
    fetcher: typeof fetch;
    botRid: number;
    token: string;
    bot: {
        bot_admin_username: string | null;
        bot_username: string | null;
    };
    chatId: string;
    userId: string;
}): Promise<boolean>;
declare function syncTelegramJoinUpdates(host: JoinHost, options?: {
    pool?: Database;
    fetcher?: typeof fetch;
    enabled?: boolean;
    shouldContinue?: () => boolean;
    logger?: Logger;
    batchSize?: number;
}): Promise<{
    skipped: boolean;
    processed: number;
    failed: number;
    fatal?: undefined;
} | {
    skipped: boolean;
    processed: number;
    failed: number;
    fatal: boolean;
}>;
export declare function createTelegramJoinRuntime(host: JoinHost): {
    syncTelegramJoinUpdates: (options?: Parameters<typeof syncTelegramJoinUpdates>[1]) => Promise<{
        skipped: boolean;
        processed: number;
        failed: number;
        fatal?: undefined;
    } | {
        skipped: boolean;
        processed: number;
        failed: number;
        fatal: boolean;
    }>;
};
export {};
