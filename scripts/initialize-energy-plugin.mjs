import pg from 'pg'

const pool = new pg.Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_DATABASE,
  user: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  options: '-c timezone=Asia/Shanghai',
  max: 1,
})

try {
  let initializer
  try {
    initializer = await import('@tgbotpress/plugin-energy/initialize')
  } catch (error) {
    if (error?.code === 'ERR_PACKAGE_PATH_NOT_EXPORTED' || error?.code === 'ERR_MODULE_NOT_FOUND') {
      console.log('Energy plugin package has no initialization entry; skipped.')
    } else {
      throw error
    }
  }

  if (initializer?.initializeEnergyPlugin) {
    const result = await initializer.initializeEnergyPlugin(pool)
    console.log(result.skipped
      ? `Energy plugin initialization skipped: ${result.reason}.`
      : `Energy plugin initialized ${result.inserted} safe configuration record(s).`)
  } else if (initializer) {
    throw new Error('Energy plugin initialization export is missing.')
  }
} catch (error) {
  console.error('Energy plugin initialization failed; continuing service startup.', error?.code || error?.name || 'unknown')
} finally {
  await pool.end()
}
