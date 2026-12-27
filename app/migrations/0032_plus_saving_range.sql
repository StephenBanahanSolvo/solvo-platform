-- C4-06 (spec 0.46): the Solvo Plus "potential savings" line shows a range
-- Steve sets, not credit plus call-outs added up (which ignored the monthly
-- fee). Launch values are Steve's, 16 Dec 2026.
INSERT OR IGNORE INTO settings (key, value, description) VALUES
  ('plus_saving_low_eur', '60', 'C4-06 Solvo Plus potential saving a month, lower end, euros'),
  ('plus_saving_high_eur', '120', 'C4-06 Solvo Plus potential saving a month, upper end, euros');
