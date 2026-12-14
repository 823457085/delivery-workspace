# Review Evidence

Use this final shape:

```text
Findings
- [P?] file:line — evidence; impact; corrective action.

Coverage
- Acceptance item -> changed path -> proof.

Verification
- Passed: exact command and result.
- Not run: exact command and reason.

Residual risk
- Specific risk or None identified.
```

For shared contracts, state both producer and consumer evidence. For UI changes, include the exercised user flow. For database, permission, money, or state-machine changes, include the forbidden or repeated-trigger path.

## Asynchronous Recovery

Before using existing tests as acceptance evidence, identify the business record, the correlation or idempotency key, and the allowed outcomes. Follow one request from the real entry point through the durable state write, the external request, redelivery or callback, and the last retry. Locate the code that can resolve each remaining state after the last retry.

| Outcome at the external service                 | Evidence to look for                                                                                                                                                                                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Confirmed not accepted                          | A retry or a compensating action can make progress after the transient failure clears. Verify the local state permits it.                                                                                                                         |
| Accepted with a lost response or receipt        | A callback, receipt replay, or reconciliation can recover the original result. Verify that recovery preserves the original key and avoids duplicate external effects.                                                                             |
| Outcome unknown, no callback, retries exhausted | A durable recovery task or an observable failure state identifies the record, has a bounded escalation path, and gives a named handler or team a way to reconcile it safely. Verify that the handler can find the original request and act on it. |

Exercise a targeted failure case when practical. Assert the persisted business state, outbound call count or key, and recovery or terminal outcome. A test that passes by returning a retryable error, suppressing a duplicate request, or logging a dead-letter warning establishes only that behavior. Confirm actual broker transfer from broker evidence when reporting a live dead-letter outcome.

Raise a blocking finding under the repository's existing severity rules when a reachable failure can leave critical work pending after retries and no supported recovery path can be traced. If recovery depends on an external contract or effective configuration that cannot be verified, record that gap and the evidence required to close it.

### Fault-window test selection

For a changed failure boundary, choose relevant cases instead of treating this as a universal checklist: crash before/after durable commit; accepted external request with a lost response; successful external request followed by local write failure; stale ownership after reclaim; retry exhaustion; duplicate or out-of-order callback; downstream throttling and recovery with backlog. When handling untrusted payloads, exercise malformed or oversized input and failure-report persistence itself.

For each selected case, state the injected failure point, preconditions and expected observable outcome. Follow the work beyond the first error: inspect durable state, ownership, call count and stable key, then show retry, reconciliation or an owned terminal outcome. For bounded batches, place a persistently failing record at the front and verify later due records still advance without losing track of the failed record. In-memory mocks, race tests, real database contention, broker receipts and target-side readback each prove different things; identify what was actually exercised. Where a remote system lacks idempotency, do not assert that the local test proves exactly-once side effects.
