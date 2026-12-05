import { createProcessSupervisor } from './process-supervisor.mjs'
import { activateBuiltinPackageOverrides } from './builtin-plugin-overrides.mjs'

const allowedModes = new Set(['all', 'web', 'worker'])
const mode = process.env.PLATFORM_PROCESS_MODE || 'web'
if (!allowedModes.has(mode)) {
  console.error('PLATFORM_PROCESS_MODE must be all, web, or worker.')
  process.exit(78)
}

const supervisor = createProcessSupervisor()

try {
  await activateBuiltinPackageOverrides()
  const migration = await supervisor.runChild({ label: 'database migration', args: ['scripts/migrate-production.mjs'] })
  if (supervisor.stopping || migration.code !== 0) {
    process.exitCode = migration.code || (supervisor.stopping ? 0 : 1)
  } else {
    const energyInitialization = await supervisor.runChild({ label: 'energy plugin initialization', args: ['scripts/initialize-energy-plugin.mjs'] })
    if (supervisor.stopping || energyInitialization.code !== 0) {
      process.exitCode = energyInitialization.code || (supervisor.stopping ? 0 : 1)
    } else {
      const services = []
      if (mode === 'all' || mode === 'web') services.push(['web', ['.output/server/index.mjs'], process.env])
      if ((mode === 'all' || mode === 'web') && process.env.WEBHOOK_PROXY_PORT) services.push(['webhook-proxy', ['scripts/webhook-proxy.mjs'], { ...process.env, UPSTREAM_PORT: process.env.PORT || '8083' }])
      if (mode === 'all' || mode === 'worker') {
        services.push(['worker', ['.output/worker.mjs'], { ...process.env, PLATFORM_WORKER_ENABLED: '1' }])
      }
      if ((mode === 'all' || mode === 'worker') && process.env.PLATFORM_MONITOR_WALLET_ENABLED === 'true') {
        services.push(['monitor-wallet-worker', ['.output/monitor-wallet-worker.mjs'], { ...process.env, PLATFORM_MONITOR_WALLET_WORKER_ENABLED: '1' }])
      }

      const result = await supervisor.runGroup(
        services.map(([label, args, env]) => ({ label, args, env, reloadOnPluginUpdate: label !== 'webhook-proxy' })),
        {
          onPluginRuntimeReload: async ({ pluginId }) => {
            console.info(`Reloading built-in plugin runtime for ${pluginId} inside the existing container`)
            await activateBuiltinPackageOverrides()
          },
        },
      )
      if (result.exitCode) process.exitCode = result.exitCode
    }
  }
} finally {
  supervisor.dispose()
}

