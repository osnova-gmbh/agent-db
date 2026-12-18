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

export interface RecoverabilityDisposition {
  readonly controllerVersion: typeof RECOVERABILITY_CONTROLLER_VERSION;
  readonly recoverability: SignalRecoverability;
  readonly action: RecoverabilityControllerAction;
  readonly shouldMaterializeSuccessor: boolean;
  readonly replanRequired: boolean;
  readonly shouldParkForInput: boolean;
  readonly shouldRequestAttention: boolean;
  readonly terminalFailure: boolean;
}

const POLICY_V1: Readonly<Record<SignalRecoverability, RecoverabilityControllerAction>> =
  Object.freeze({
    automatic_retry: 'retry',
    agent_replan: 'replan',
    requires_user_input: 'wait_for_input',
    requires_operator: 'request_attention',
    nonrecoverable: 'fail',
  });

export const RECOVERABILITY_DISPOSITIONS_V1: Readonly<
  Record<SignalRecoverability, RecoverabilityDisposition>
> = Object.freeze({
  automatic_retry: Object.freeze({
    controllerVersion: RECOVERABILITY_CONTROLLER_VERSION,
    recoverability: 'automatic_retry',
    action: 'retry',
    shouldMaterializeSuccessor: true,
    replanRequired: false,
    shouldParkForInput: false,
    shouldRequestAttention: false,
    terminalFailure: false,
  }),
  agent_replan: Object.freeze({
    controllerVersion: RECOVERABILITY_CONTROLLER_VERSION,
    recoverability: 'agent_replan',
    action: 'replan',
    shouldMaterializeSuccessor: true,
    replanRequired: true,
    shouldParkForInput: false,
    shouldRequestAttention: false,
    terminalFailure: false,
  }),
  requires_user_input: Object.freeze({
    controllerVersion: RECOVERABILITY_CONTROLLER_VERSION,
    recoverability: 'requires_user_input',
    action: 'wait_for_input',
    shouldMaterializeSuccessor: false,
    replanRequired: false,
    shouldParkForInput: true,
    shouldRequestAttention: false,
    terminalFailure: false,
  }),
  requires_operator: Object.freeze({
    controllerVersion: RECOVERABILITY_CONTROLLER_VERSION,
    recoverability: 'requires_operator',
    action: 'request_attention',
    shouldMaterializeSuccessor: false,
    replanRequired: false,
    shouldParkForInput: false,
    shouldRequestAttention: true,
    terminalFailure: false,
  }),
  nonrecoverable: Object.freeze({
    controllerVersion: RECOVERABILITY_CONTROLLER_VERSION,
    recoverability: 'nonrecoverable',
    action: 'fail',
    shouldMaterializeSuccessor: false,
    replanRequired: false,
    shouldParkForInput: false,
    shouldRequestAttention: false,
    terminalFailure: true,
  }),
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

export function resolveRecoverabilityDisposition(
  recoverability: SignalRecoverability,
  policyVersion: number = RECOVERABILITY_CONTROLLER_VERSION,
): RecoverabilityDisposition {
  if (policyVersion !== RECOVERABILITY_CONTROLLER_VERSION) {
    throw new Error('unsupported_recoverability_controller_version');
  }
  const disposition = RECOVERABILITY_DISPOSITIONS_V1[recoverability];
  if (!disposition) throw new Error('unsupported_recoverability');
  return disposition;
}
