-- Albums: several files under one link. Two new tables, nothing existing changes.
-- An album stores no files, only which items it shows and in what order. It is deleted when the last of them is gone.
CREATE TABLE IF NOT EXISTS albums (
  id           TEXT PRIMARY KEY,
  created_at   INTEGER NOT NULL,
  delete_token TEXT NOT NULL,
  owner        TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS album_items (
  album_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  item_id  TEXT NOT NULL,
  PRIMARY KEY (album_id, position)
);
