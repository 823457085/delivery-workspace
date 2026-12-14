# Delivery-path migration and metric evidence

## Replacing a path

For each affected environment, map actual producers, consumers, switches, destinations, durable state and deployment versions. Check what happens when the producer remains enabled while the consumer is disabled. Establish start offsets, history coverage and whether the new path can replay events produced before activation; do not infer historical coverage from a live consumer.

Before suggesting that the old path be disabled, specify and verify:

- parallel-running behavior, a stable deduplication key, and the consequences of missed or duplicate events;
- historical backfill and incremental/full reconciliation, including ownership and repair of differences;
- a representative observation window and agreed thresholds for end-to-end freshness, backlog/oldest due age, failures, dead letters and unexplained differences;
- recovery after restart, downtime, exhausted retry and missed offsets; a discoverable handler for work that cannot recover automatically;
- rollback trigger, responsible operator, affected environments and treatment of in-flight or already accepted work. If either path cannot safely run simultaneously, state the required ordering.

Distinguish an implemented capability from effective configuration and from end-to-end runtime proof. A source row change or broker acknowledgement alone does not prove the new consumer produced the business result. If evidence is missing, leave the cutover decision open and name the evidence needed.

## Interpreting metrics

Check whether collection, exporters and aggregation jobs are actually enabled; verify environment, source, version, time zone, retention, lookback, labels and recent successful collection before using a chart. A missing series is not a zero. Determine whether zero means no traffic, no matching data, a stopped collector or failed aggregation. State each metric's event unit, interval, completion boundary, cardinality and scope (process, replica, source or destination); counters reset on restart unless proven otherwise.

Correlate input, completed work, backlog, oldest eligible item, last successful poll, failures and recovery over a stated window. A high age of the latest source event may mean an idle source; it is not independently proof of backlog. Summaries from one component do not prove downstream application completion. Avoid expensive queue scans without checking access patterns and capacity.
