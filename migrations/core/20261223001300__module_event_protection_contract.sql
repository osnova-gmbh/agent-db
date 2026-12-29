-- Add the fixed immutable-mutation trigger to the current module ABI. Historical
-- contract snapshots and approvals remain immutable; this minor is additive.
INSERT INTO core.module_platform_contracts (major, minor, sha256)
VALUES (2, 1, 'cd51155900e7ebdb319e59bc8aebde8ae994f5512d9368fcf61cb1bbd02c84ff');
