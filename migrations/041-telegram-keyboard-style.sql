ALTER TABLE t_telegram_bot_keyboard
  ADD COLUMN IF NOT EXISTS keyboard_style varchar(16);
