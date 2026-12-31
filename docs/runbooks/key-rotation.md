# Key rotation

## OIDC / human and service JWT verification

1. Publish new JWKS keys at the configured `AGENTDB_OIDC_JWKS_URI`.
2. Allow JWKS cache refresh (default clock-skew bound applies).
3. Retire old keys only after all issued tokens expire.

AgentDb validates issuer, audience, algorithms, and JWKS locally. It does not store provider private keys.

## Worker pool credential

1. Generate a new `AGENTDB_WORKER_CREDENTIAL`.
2. Rolling restart API processes with the new value.
3. Update worker deployments to send the new credential on `/v1/worker/*` routes.
4. Revoke the old credential from configuration; stale credentials receive `401`.

## Provider callback signing secret

1. Generate a new `AGENTDB_PROVIDER_CALLBACK_SECRET`.
2. Restart API with the new secret.
3. Update provider adapters to sign callbacks with the new secret.
4. Reject callbacks signed with the retired secret.

## Object store access keys

The standalone install stores artifact bytes in the artifact directory with the filesystem
backend (`AGENTDB_ARTIFACT_STORE=filesystem`) and has no object-store keys to rotate; access is
limited to the `agentdb` service user that owns `AGENTDB_ARTIFACT_ROOT`. This section applies
when artifacts use an external S3-compatible bucket (`AGENTDB_ARTIFACT_STORE=s3`):

1. Create new S3 access keys with the same bucket policy.
2. Update `AGENTDB_OBJECT_STORE_ACCESS_KEY` and `AGENTDB_OBJECT_STORE_SECRET_KEY`.
3. Restart API and coordinator.
4. Delete retired keys after verifying artifact read/write through `/ready`.

## Database role passwords

`agentdb migrate` never changes the password of an existing role. It checks that every
existing login role accepts the password in `agentdb.env` and stops, before any change, when
one does not. Rotate a role password deliberately:

1. As a database administrator, set the new password with `ALTER ROLE <role> PASSWORD ...`
   (for example with `\password <role>` in `psql`, which does not echo or log it).
2. Store the new password in the secret store and `agentdb.env`.
3. Restart API and coordinator; a restart of the migrator is not required for runtime roles.
4. Run `agentdb verify` to confirm role grants and compatibility surfaces.

## Limitations

- External publisher signing keys and automated key-rotation APIs are deferred (build specification section 20).
- Rotation never logs old or new secret values; use redacted diagnostics from deployment config only.
