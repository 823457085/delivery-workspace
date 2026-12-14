---
name: async-delivery-reliability
description: Design, assess, or improve asynchronous delivery workflows such as CDC, outbox, queues, webhooks, notification workers, and asynchronous remote configuration. Use when the task concerns acknowledgement boundaries, idempotency, ownership, backlog, retries, observability, or recovery across persistent state and external delivery.
---

# Asynchronous Delivery Reliability

Apply this skill to the actual requested workflow, not every service with a background task. Establish whether the user wants design, diagnosis, review, or implementation; diagnosis and review are read-only unless a change is requested. Respect repository instructions and require the applicable authorization before any production writes, replay, deployment, or destructive cleanup.

## Trace the evidence and contract

Identify producer, durable fact source, acknowledgement point, task/consumer, external destination, and final business outcome. Follow a representative event through actual code, storage, configuration, and available runtime evidence. Record stable correlation IDs and the exact meaning of each state. A committed enqueue, broker acknowledgement, external acceptance, local status update, and end-consumer outcome are distinct; do not report a later boundary as proven by an earlier one. Distinguish source evidence, inference, test results, and unverified live behavior.

Map each crash or timeout window, especially before persistence, after persistence before acknowledgement, after external acceptance before response, and after response before status persistence. Identify the responsible recovery path when retries expire. A timeout is an unknown outcome unless stronger evidence establishes otherwise; local idempotency cannot guarantee that a remote side effect happens exactly once.

## Examine the design for its actual workload

- **Identity and idempotency:** specify key ownership, namespace, stable retries, collision handling, payload conflicts, retention and behavior after expiry or archive. Include destination-side support or reconciliation for uncertain external outcomes.
- **Ownership:** verify bounded claims, lease or lock lifetime, conditional finalization, stale-worker behavior, long-running work and clock source. Consider renewal only where the measured execution envelope warrants it.
- **Retry and recovery:** distinguish transient, permanent, throttled and unknown outcomes; bound retries with suitable backoff and jitter. Verify failed/dead records are discoverable, owned and recoverable. Design preview, eligibility, limits, audit and duplicate risk before any replay; never assume old dead records automatically recover.
- **Capacity and contention:** estimate peak input, service rate, acceptable lag, storage growth and recovery throughput. Inspect actual SQL, indexes, execution plans, batch sizes, ordering, transaction duration and lock waits against realistic data and replicas. Treat active/history separation, partitions, different claim algorithms or MQ as options justified by evidence, not defaults.
- **Isolation and backpressure:** assess producer quotas, queue bounds, destination limits, priority/fairness, overload behavior and recovery storms. Define if accepted work may expire and who can safely drop or coalesce it.
- **Observability:** expose separately accepted, claimed, attempted, externally accepted, finalized, retried, failed and recovered counts, with explicit units. Track queue depth, oldest due age, throughput, latency, last successful poll, lease loss and persistence errors. An idle worker with no backlog is not automatically unhealthy. Avoid high-cardinality labels and secrets; use an independent alert path for failure of the notification service itself.
- **Data lifecycle:** define retention, privacy, archive and deletion for payload, audit, deduplication and failure records. Preserve idempotency guarantees across cleanup and state the supported replay window.
- **Malformed records:** bound input and persisted diagnostics independently; validate encoding, size, enum and unknown-value behavior without silently changing business meaning. Check that reporting a failure cannot itself fail on the same input. Make poison records discoverable and isolate or recover them without indefinitely blocking unrelated work; retain safe evidence and respect compatibility of existing keys and fingerprints.

When replacing an existing delivery or refresh path, read [migration and metrics checks](references/migration-and-metrics.md). When delivery changes a remote device or service configuration, read [remote configuration checks](references/remote-configuration.md).

## Verification and handoff

Select tests proportional to risk: duplicate concurrent submissions, crash/restart, stale leases, success with lost response, persistence failure after external acceptance, retry exhaustion, recovery, overload and downstream throttling. Use a representative real database for query plans, lock contention and multi-replica tests when needed; mocks and passing unit tests do not establish live database or external delivery behavior. Compare throughput, oldest due age and error trends over a stated observation window, not a single peak or idle sample.

Report confirmed evidence and concrete risks first, then prioritized actions with owners or verification needed. Separate a proposed design from implemented behavior and deployed runtime state. For a code-diff review, use the repository's review process and severity rules; this skill does not replace an independent diff review or authorize implementation, replay, or deployment by itself.
