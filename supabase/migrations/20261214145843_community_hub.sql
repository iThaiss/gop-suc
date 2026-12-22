SET LOCAL search_path = gopsuc, pg_catalog;
CREATE TABLE identities(
 member_id text PRIMARY KEY REFERENCES member_accounts(id) ON DELETE CASCADE,
 google_sub text UNIQUE, recovery_hash text UNIQUE);
CREATE TABLE creators(
 id text PRIMARY KEY, member_id text NOT NULL UNIQUE REFERENCES member_accounts(id) ON DELETE CASCADE,
 label text NOT NULL, bio text NOT NULL, proof text NOT NULL,
 state text NOT NULL CHECK(state IN ('pending','verified','declined')), feedback text NOT NULL DEFAULT '');
CREATE TABLE proposals(
 slug text PRIMARY KEY, creator text NOT NULL REFERENCES creators(id),
 title text NOT NULL, description text NOT NULL, category text NOT NULL, location text NOT NULL,
 cover text NOT NULL, goal integer NOT NULL CHECK(goal>0), created bigint NOT NULL,
 state text NOT NULL CHECK(state IN ('pending','approved','declined')), feedback text NOT NULL DEFAULT '');
CREATE INDEX proposals_owner ON proposals(creator,created);
CREATE TABLE discussion(
 id text PRIMARY KEY, slug text NOT NULL REFERENCES campaigns(slug), member_id text NOT NULL REFERENCES member_accounts(id),
 parent text REFERENCES discussion(id), author text NOT NULL, body text NOT NULL,
 created bigint NOT NULL, hidden integer NOT NULL DEFAULT 0 CHECK(hidden IN (0,1)));
CREATE INDEX discussion_feed ON discussion(slug,created);
CREATE INDEX discussion_author ON discussion(member_id);
CREATE INDEX discussion_parent ON discussion(parent);
CREATE TABLE follows(
 member_id text NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
 slug text NOT NULL REFERENCES campaigns(slug), since bigint NOT NULL, PRIMARY KEY(member_id,slug));
CREATE INDEX follows_slug ON follows(slug);
CREATE TABLE notices(
 id text PRIMARY KEY, member_id text NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
 slug text, message text NOT NULL, created bigint NOT NULL, seen integer NOT NULL DEFAULT 0);
CREATE INDEX notices_history ON notices(member_id,created DESC);
ALTER TABLE identities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON identities FROM public,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON identities TO gopsuc_runtime;
CREATE POLICY identities_server ON identities FOR ALL TO gopsuc_runtime USING(true) WITH CHECK(true);
ALTER TABLE creators ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON creators FROM public,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON creators TO gopsuc_runtime;
CREATE POLICY creators_server ON creators FOR ALL TO gopsuc_runtime USING(true) WITH CHECK(true);
ALTER TABLE proposals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON proposals FROM public,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON proposals TO gopsuc_runtime;
CREATE POLICY proposals_server ON proposals FOR ALL TO gopsuc_runtime USING(true) WITH CHECK(true);
ALTER TABLE discussion ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON discussion FROM public,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON discussion TO gopsuc_runtime;
CREATE POLICY discussion_server ON discussion FOR ALL TO gopsuc_runtime USING(true) WITH CHECK(true);
ALTER TABLE follows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON follows FROM public,anon,authenticated;
GRANT SELECT,INSERT,DELETE ON follows TO gopsuc_runtime;
CREATE POLICY follows_server ON follows FOR ALL TO gopsuc_runtime USING(true) WITH CHECK(true);
ALTER TABLE notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON notices FROM public,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON notices TO gopsuc_runtime;
CREATE POLICY notices_server ON notices FOR ALL TO gopsuc_runtime USING(true) WITH CHECK(true);
