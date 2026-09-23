/** Frozen P0 boundary for queue-owned jobs. No vendor types cross HTTP. */
export const QUEUE_DELIVERY_CONTRACT_VERSION = 'pgboss-1' as const;

/** The server chooses this from authenticated tenant, worker pool, and job kind. */
export type QueueJobKind =
  | 'run'
  | 'task'
  | 'continuation'
  | 'timer'
  | 'action_dispatch'
  | 'action_reconcile'
  | 'mailbox_scan'
  | 'attachment_intake'
  | 'invoice_processing'
  | 'approval_review'
  | 'maintenance';

/** Internal binding to one fetched delivery. retryCount starts at zero. */
export interface QueueDeliveryIdentity {
  readonly queueName: string;
  readonly jobId: string;
  readonly retryCount: number;
}

/** HTTP claim addition; businessKey remains stable across distinct queue jobs. */
export interface QueueDeliveryClaim {
  readonly contractVersion: typeof QUEUE_DELIVERY_CONTRACT_VERSION;
  readonly jobId: string;
  readonly deliveryGeneration: number;
  readonly businessKey: string;
  readonly attemptId: string;
  readonly token: string;
}

/** A later event creates a new job when work waits or needs review. */
export type QueueDeliveryOutcome =
  | 'completed'
  | 'retryable_failure'
  | 'waiting'
  | 'review_required'
  | 'cancelled';

/** Stable across replay of the same business transition, independent of queue retention. */
export interface QueueContinuationIdentity {
  readonly tenantId: string;
  readonly businessKey: string;
  readonly transition: string;
  readonly transitionVersion: number;
}
