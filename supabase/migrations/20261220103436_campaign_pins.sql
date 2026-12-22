ALTER TABLE gopsuc.campaigns ADD COLUMN pin text NOT NULL DEFAULT '', ADD COLUMN pin_demo integer NOT NULL DEFAULT 0;
ALTER TABLE gopsuc.proposals ADD COLUMN pin text NOT NULL DEFAULT '';
-- Illustrative points for the six sample campaigns only. Never use for directions.
UPDATE gopsuc.campaigns c SET pin=v.coords,pin_demo=1 FROM (VALUES
  ('lop-hoc-sau-mua','15.905,107.647'),
  ('com-am-tan-nha','15.573,108.469'),
  ('bep-am-cuoi-tuan','16.061,108.205'),
  ('tram-tru-mua','16.072,108.072'),
  ('vat-tu-sau-mua','16.557,107.463'),
  ('tu-sach-luan-phien','16.463,107.590')
) AS v(slug,coords) WHERE c.slug=v.slug AND c.pin='' AND c.owner='organizer';
