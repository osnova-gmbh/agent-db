export const RECOVERABILITY_CONTROLLER_VERSION = 1 as const;

export type SignalRecoverability =
  | 'automatic_retry'
  | 'agent_replan'
  | 'requires_user_input'
  | 'requires_operator'
  | 'nonrecoverable';

export type RecoverabilityControllerAction =
  | 'retry'
  | 'replan'
  | 'wait_for_input'
  | 'request_attention'
  | 'fail';

const POLICY_V1: Readonly<Record<SignalRecoverability, RecoverabilityControllerAction>> =
  Object.freeze({
    automatic_retry: 'retry',
    agent_replan: 'replan',
    requires_user_input: 'wait_for_input',
    requires_operator: 'request_attention',
    nonrecoverable: 'fail',
  });

export function mapRecoverability(
  recoverability: SignalRecoverability,
  policyVersion: number = RECOVERABILITY_CONTROLLER_VERSION,
): RecoverabilityControllerAction {
  if (policyVersion !== RECOVERABILITY_CONTROLLER_VERSION) {
    throw new Error('unsupported_recoverability_controller_version');
  }
  const action = POLICY_V1[recoverability];
  if (!action) throw new Error('unsupported_recoverability');
  return action;
}
