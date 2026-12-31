export {
  EXACT_ROLE_NAMES,
  FORBIDDEN_ROLE_ALIASES,
  assertNoForbiddenAlias,
  quoteIdent,
  rolePlan,
  type ExactRoleName,
  type RoleAttributes,
} from './plan.js';
export {
  ROLE_CANARY_ENV,
  VERIFY_MEMBERSHIP_SQL,
  VERIFY_ROLE_SQL,
  loginPasswordEnv,
  provisionRoleStatements,
  redactSecrets,
  resolveRolePassword,
} from './provision.js';
export {
  assertLoginRolesAuthenticate,
  checkLoginRolePasswords,
  existingLoginRoles,
  loginRoleNames,
  type RoleAuthenticationFailure,
  type RoleConnectionTarget,
} from './authenticate.js';
