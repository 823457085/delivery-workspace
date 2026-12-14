---
name: go-service-code-review
description: Review Go backend services for Raytheon middleware engineering standards, including DDD layering, Bootstrap Adapter startup, Nacos configuration, Makefile/Docker conventions, logging, testing, and deployment readiness. Use for Go service code review, G3 提测准入 review, backend refactoring review, or implementation-plan validation.
---

# Go Service Code Review

Use this skill for Go service implementation or review work.

## Reference Files

Load only what is needed:

- `../../core/go-coding-standard.md` for general Go language, testing, security, and G3 提测准入 rules.
- `../../core/go-service-engineering-standard.md` for company service architecture, Bootstrap, Nacos, Docker, Makefile, and review checklist.
- `../../core/code-review-standard.md` for MR/PR review dimensions, finding severity, and required evidence.
- `../../core/unit-test-standard.md` for unit test scope, coverage, exceptions, and GitLab MR review rules.
- `../../core/api-contract-standard.md` when HTTP/gRPC/Webhook contracts change.
- `../../core/db-change-standard.md` when migrations, SQL, schema, or data repair logic changes.
- `../../core/self-test-evidence-standard.md` when reviewing G3/self-test or PR evidence.
- [Asynchronous recovery checks](../independent-diff-review/references/review-evidence.md#asynchronous-recovery) when an external write is coordinated with persisted state, retries, or callbacks.
- For money, verify exact representation and conversions against the Go and database standards. For locks or a changed transaction, verify the protected invariant, lock footprint, concurrency evidence, and any external I/O. Apply findings to the changed path, not to library or SQL keywords alone.

## Review Order

1. Build and tests: run the repository's standard commands where practical.
2. Architecture: verify domain, service, application, and infrastructure dependencies flow in one direction.
3. Startup: verify `cmd/*/main.go` is thin and initialization lives in a Bootstrap Adapter or equivalent.
4. Configuration: verify `-f` config path support, Nacos separation, no committed secrets, and enabled flags for optional components. Prefer Nacos for runtime business configuration; if K8s Secret or environment injection is used, check the material benefit or necessity and operational tradeoffs. Nacos bootstrap connection settings may remain local or platform-provided. Verify configuration publication, activation, failure handling, secret protection and key rotation compatibility per the engineering standard.
5. Domain model: verify key entities, identifiers, ownership boundaries, status transitions, and timeline/audit records are explicit. Flag god-store, full object graph mutation, and handler-driven domain rules.
6. Data access: verify repositories use one project-standard ORM/query style, bounded SQL predicates, stable pagination, and projection/aggregate tables for operational metrics when detail scans cannot meet latency targets.
7. Runtime: verify health checks, graceful shutdown, logging, context propagation, and resource cleanup.
8. Contracts and data: verify API error codes, auth, idempotency, numeric/monetary precision, DB compatibility, migration safety, and rollback evidence when applicable.
9. Delivery: verify Makefile/Docker/Jenkins expectations and local development commands.
10. Findings: report bugs and risks first, with file/line references.

## Numeric and Monetary Precision

For money or other values whose contract requires exact decimal arithmetic, apply [Go coding standard §8.1](../../core/go-coding-standard.md#81-金额精度) and the [database change standard](../../core/db-change-standard.md):

- Check that domain arithmetic and monetary storage use the project's exact decimal type or a sufficiently sized integer in declared units. Parse decimal strings or integers directly; in Go, trace `strconv.ParseFloat`, `NewFromFloat`, `.InexactFloat64()`, or `int64(amount * 100)` to confirm whether floating point reaches exact arithmetic or storage.
- Verify that conversions follow the currency, unit, and external contract. Check the rounding point and mode, representable range, and overflow behavior. Exercise relevant scale boundaries (for example, a zero-decimal currency when supported).
- When an existing external contract requires floating point, keep it in the adapter and document the conversion rule and precision limits. Conversion cannot recover precision already lost. Do not treat compatibility at the boundary as permission to use floating point for domain calculations or authoritative monetary storage.

## Architecture Smells

Escalate these as review findings when they affect correctness, operability, or future delivery:

- A single store or `Mutate` path loads and rewrites the full application state for ordinary writes.
- Domain rules live mainly in HTTP handlers, cron callbacks, or storage implementations instead of domain/application services.
- Core entities are identified by mutable display text instead of stable IDs.
- Reporting dashboards scan raw event/detail tables for every request when the product needs predictable latency.
- Cache is introduced without a source-of-truth rule, invalidation trigger, TTL policy, and degraded behavior.
- ORM, raw SQL, transaction management, logging, and error wrapping are mixed without a clear boundary.

## Output

For reviews, lead with findings ordered by severity:

- `[P0]` blocks release or corrupts data
- `[P1]` likely production bug, security issue, or serious maintainability risk
- `[P2]` important but not immediately blocking
- `[P3]` polish or optional improvement

If no issues are found, say so and mention remaining test or deployment risk.
