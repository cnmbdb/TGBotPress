import type { Plugin } from 'vite'

export declare function shouldExternalizeBuiltinPluginRuntimeImport(source: string, ssr?: boolean): boolean
export declare const builtinPluginRuntimeImports: Plugin
