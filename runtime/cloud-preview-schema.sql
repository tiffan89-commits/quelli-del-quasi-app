CREATE TABLE IF NOT EXISTS fanta.cloud_preview_blobs (
  store text NOT NULL,
  key text NOT NULL,
  data jsonb NOT NULL,
  etag text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (store, key)
);
