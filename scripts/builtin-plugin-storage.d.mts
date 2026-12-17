export const builtinPluginIds: readonly string[]
export function builtinPluginRoot(env?: NodeJS.ProcessEnv, cwd?: string): string
export function prepareBuiltinPluginStorage(options?: {env?:NodeJS.ProcessEnv;cwd?:string;uid?:number;gid?:number}): Promise<string>
