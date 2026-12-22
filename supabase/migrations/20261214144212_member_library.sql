CREATE TABLE IF NOT EXISTS gopsuc.member_library(
  member_id text NOT NULL REFERENCES gopsuc.member_accounts(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('saved','gift','shift')),
  reference text NOT NULL CHECK(length(reference) BETWEEN 1 AND 128),
  added bigint NOT NULL,
  PRIMARY KEY(member_id,kind,reference)
);
CREATE INDEX IF NOT EXISTS member_library_time ON gopsuc.member_library(member_id,added DESC);
ALTER TABLE gopsuc.member_library ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gopsuc.member_library FROM public,anon,authenticated;
GRANT SELECT,INSERT,DELETE ON gopsuc.member_library TO gopsuc_runtime;
CREATE POLICY library_server ON gopsuc.member_library FOR ALL TO gopsuc_runtime USING(true) WITH CHECK(true);
