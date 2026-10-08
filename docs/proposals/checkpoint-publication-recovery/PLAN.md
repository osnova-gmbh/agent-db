# Checkpoint publication recovery

The existing Runtime continuation contract saves operation identity and results
before later effects. AgentDb currently exposes that checkpoint to a replacement
only after park. A process failure between checkpoint publication and park can
therefore hide recovery evidence that already committed.

Scope: one additive migration over schema 191, existing create-checkpoint API,
producer tests, and matching generated release metadata. No new API, checkpoint
deduplication, invoice source, deployment, or production data changes.

1. Replace `core.cmd_create_checkpoint` in migration 192. Keep the current
   worker/attempt/generation/lease checks and attempt lock. Require the current
   latest running execution and its matching work item. Acquire the work lock
   without waiting on inverse-order terminal mutations. Validate the existing
   checkpoint version and limit the actual `jsonb::text` bytes to 65,536, matching
   `claim_build_resume`, before inserting anything.
2. Insert the immutable checkpoint and atomically set that work item's
   `resume_checkpoint_id` and `prior_execution_id`, with its normal version/time
   update. Preserve the existing attributed checkpoint event and response.
   Existing exact-latest park checks and append-only checkpoint semantics stay.
3. Prove publication followed by process/lease loss without park returns the
   latest exact checkpoint and prior execution on replacement. Cover run,
   run-plus-task and task-shaped work with existing run-root input lineage.
   Verify stale ownership, old execution and oversized publication leave both
   checkpoint rows and recovery binding unchanged. Verify exact-latest park
   fencing and its normal successor behavior remain valid.
4. Advance the schema surface and regenerate the existing release manifests,
   OpenAPI and clients. The canonical Python client requires a new immutable
   version because its schema compatibility identity changes; coordinate the
   complete consumer pin update with the parent agent.
5. Run static/contract checks and targeted isolated PostgreSQL tests, obtain
   independent SQL/security review, and deliver a reviewed component commit.
   Run real service proofs only during the shared serialized test window;
   preserve every non-task container, port and volume.

Locking review must check replacement, cancellation and execution completion
races. A rejected or unconfirmed checkpoint write must never authorize more
effects in Runtime. Near-limit acceptance must measure PostgreSQL's own byte
length rather than assuming compact JSON size.

## Component evidence

The additive migration and test source passed independent SQL/security review.
The real PostgreSQL fixture passed all seven cases on 8 October 2026, including
all three parent shapes after lease loss without park, exact 65,536-byte resume,
stale/older/finished execution rejection, oversized publication with no row/pin
mutation, unchanged latest-checkpoint park fencing, and immediate failure behind
an inverse-order work lock. The disposable fixture completed and cleaned its own
project in 554.32 seconds; most elapsed time was repeated cold bootstrap Docker
process overhead. No production resource was involved.

The source build, strict fixture TypeScript check, and generated-contract check
passed. The contract suite passed 196 cases; its existing TypeScript shadow
generator case hit its 30-second timer under host load. The targeted five-case
generator rerun passed in 19.62 seconds with every original assertion retained.
Canonical Python client 0.2.8 was generated from source commit
`1dd95804bda05e9967cfb82502b9d0a6e1d15be5`; all 22 transport tests passed.
The wheel SHA-256 is
`0c38a9dafd4a252760c542ef0799549c08cae91542110c6cb521f1f2bfcc517b`.
Its OpenAPI SHA-256 is
`20f6921e52e33d3167ea1e459cd8b47249174dd2ff7bed2bcf97ff85d16e9c9b`.

A separately reviewed fixture-only change uses the existing direct PostgreSQL
bootstrap path for ordinary cold fixtures too. It preserves the selected
localhost port, bootstrap credentials, original SQL order, one connection and
autocommit per statement, and container cleanup. Its fresh-database recovery
smoke passed in 42.34 seconds, replacing the repeated Docker process overhead.
Production startup is unchanged. Exact-head hosted checks and PR merge remain
pending; no registry publication or deployment is claimed.
