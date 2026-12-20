// Test-only administrator binding for local and packaged stacks.
//
// The PG17 baseline seeds no bootstrap administrator (the pre-baseline migration 000008
// did), so the test-only admin token `agentdb.local/platform-admin` from
// AGENTDB_TEST_IDENTITY_TOKENS resolved to no principal and every admin request answered
// 401 authentication_required. Stacks that use that token bind it to an active
// platform_admin principal with this idempotent SQL, run as the database owner. The
// `agentdb.local` issuer is refused in production mode, so the row grants nothing there.
export const LOCAL_ADMIN_PRINCIPAL_ID = '11111111-1111-4111-8111-111111111111';

export const LOCAL_ADMIN_SEED_SQL = [
  `INSERT INTO core.principals (principal_id, kind, display_name)
     VALUES ('${LOCAL_ADMIN_PRINCIPAL_ID}', 'platform_admin', 'Local trial administrator')
     ON CONFLICT (principal_id) DO NOTHING;`,
  `INSERT INTO core.principal_identities (principal_id, issuer, subject, key_id, key_algorithm)
     VALUES ('${LOCAL_ADMIN_PRINCIPAL_ID}', 'agentdb.local', 'platform-admin',
             'local-e2e-admin', 'ML-DSA-65')
     ON CONFLICT (issuer, subject) DO NOTHING;`,
].join('\n');
