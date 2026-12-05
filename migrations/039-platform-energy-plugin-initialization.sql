CREATE TABLE IF NOT EXISTS t_platform_energy_plugin_initialization (
  seed_key text PRIMARY KEY,
  completed_at timestamptz NOT NULL DEFAULT now()
);
