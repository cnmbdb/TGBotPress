export function shouldExternalizeBuiltinPluginRuntimeImport(source, ssr) {
  return ssr === true && /^@tgbotpress\/plugin-[^/]+(?:\/.*)?$/u.test(source)
}

export const builtinPluginRuntimeImports = {
  name: 'tgbotpress-plugin-runtime-imports',
  enforce: 'pre',
  resolveId(source, _importer, options) {
    if (shouldExternalizeBuiltinPluginRuntimeImport(source, options?.ssr)) return { id: source, external: true }
    return null
  },
}
