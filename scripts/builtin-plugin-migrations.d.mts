import type { Pool } from 'pg'
export function applyBuiltinPluginMigrations(args:{pool:Pick<Pool,'connect'>;pluginId:string;packageRoot:string;migrations?:readonly string[]}):Promise<void>
