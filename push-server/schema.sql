CREATE TABLE IF NOT EXISTS subs (
  id TEXT PRIMARY KEY,
  sub TEXT NOT NULL,              -- PushSubscription JSON (endpoint + keys)
  prefs TEXT NOT NULL,            -- {enabled,start,end,interval,tz}
  last_drink INTEGER DEFAULT 0,   -- ms
  paused_until INTEGER DEFAULT 0, -- ms; hedefe ulaşınca gün sonuna kadar
  last_sent INTEGER DEFAULT 0,    -- son su bildirimi, ms
  alarms TEXT DEFAULT '[]',       -- görev/vakit zamanları (ms), metin yok
  created INTEGER,
  updated INTEGER
);
