CREATE TABLE externally_applied_probe (
  id integer PRIMARY KEY,
  value text NOT NULL
);

INSERT INTO externally_applied_probe (id, value) VALUES (1, 'external-sql-ok');
