BEGIN;
ALTER TABLE t_energy_platform ADD COLUMN IF NOT EXISTS fast_mode_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE t_energy_platform ADD COLUMN IF NOT EXISTS fast_mode_enabled_at timestamptz;
CREATE TABLE IF NOT EXISTS t_energy_fast_observation (
  trade_rid bigint PRIMARY KEY REFERENCES t_energy_wallet_trade_list(rid) ON DELETE CASCADE,
  block_number bigint NOT NULL,
  block_id varchar(64) NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT now(),
  finalized_at timestamptz,
  unconfirmed_alerted_at timestamptz
);
COMMIT;
