INSERT INTO core.event_types(type_key,display_name) VALUES
 ('module.command.denied','Module command denied'),('module.command.succeeded','Module command succeeded'),
 ('module.installed','Module installed'),('module.installation.failed','Module installation failed'),
 ('module.settings.changed','Module settings changed'),('application.bound','Application bound'),
 ('module.grant.changed','Module grant changed');
INSERT INTO core.event_type_versions(type_key,type_version,contract) SELECT type_key,1,'{"source":"approved_module_dispatch"}'::jsonb FROM core.event_types WHERE type_key IN('module.command.denied','module.command.succeeded','module.installed','module.installation.failed','module.settings.changed','application.bound','module.grant.changed');
