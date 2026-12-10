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

For an external S3 service:

1. Create new S3 access keys with the same bucket policy.
2. Update `AGENTDB_OBJECT_STORE_ACCESS_KEY` and `AGENTDB_OBJECT_STORE_SECRET_KEY`.
3. Restart API and coordinator.
4. Delete retired keys after verifying artifact read/write through `/ready`.

For the standalone `object-store` service (versitygw), the same two variables
are also its root credentials (`ROOT_ACCESS_KEY_ID` and
`ROOT_SECRET_ACCESS_KEY` in `infra/compose/standalone.yaml`), so old and new keys
cannot overlap:

1. Update both variables in `.env.standalone`.
2. Recreate `object-store`, then API and coordinator
   (`docker compose ... up -d --force-recreate object-store api coordinator`).
3. Verify artifact read/write through `/ready`.

## Database role passwords

1. Rotate passwords in the secret store and `.env.standalone`.
2. Restart migrator is not required for runtime roles; restart API and coordinator.
3. Run `agentdb verify` to confirm role grants and compatibility surfaces.

## Limitations

- External publisher signing keys and automated key-rotation APIs are deferred (build specification section 20).
- Rotation never logs old or new secret values; use redacted diagnostics from deployment config only.
