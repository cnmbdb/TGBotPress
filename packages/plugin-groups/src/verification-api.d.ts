import type { Pool } from 'pg';
export type VerificationHost = {
    db: Pick<Pool, 'query' | 'connect'>;
    cookie: (name: string, value: string, maxAge: number) => string;
    cookies: (request: Request) => Record<string, string>;
    digest: (value: string) => string;
    equalTokens: (left: string, right: string) => boolean;
    isToken: (value: unknown) => value is string;
    sendVerifiedJoinNotification: (...args: any[]) => Promise<any>;
};
export type PublicVerification = {
    origin: () => string | undefined;
    path: string;
    siteKey: () => string | undefined;
    verify: (request: Request, tokenHash: string) => Promise<boolean>;
};
export declare const joinClawTarget: (tokenHash: string) => string;
export declare function isSignedTelegramUser(initData: unknown, botToken: string, userId: string, now?: number): boolean;
export declare function verificationAsset(request: Request, name: string): Promise<Response>;
export declare function createVerificationApi(host: VerificationHost, publicVerification?: PublicVerification): (request: Request) => Promise<Response>;
