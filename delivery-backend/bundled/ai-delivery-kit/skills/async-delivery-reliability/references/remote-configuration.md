# Remote configuration delivery and effective state

Use these checks for asynchronously distributed device or service configuration, where saving a desired value and proving that the target applied it are distinct. Trace the actual code and protocol; not every target supports acknowledgements or readback.

- Identify the authoritative desired value, target identity and mapping, version/generation, update source, and effective value when observable. Check that a stale writer, delayed message, retry or reconnect cannot silently overwrite a newer desired version.
- Define evidence for saved, dispatched, transport accepted, target received, target applied, and read back. Record only states supported by the protocol; API success, broker acceptance, or a publish receipt does not by itself prove application on the target.
- Treat timeout or lost acknowledgement as unknown unless there is stronger evidence. Determine safe retry/idempotency, ordering, expiry/deadline, offline behavior, reconnect reconciliation and rollback. Separate a deadline that stops future commands from revoking work already dispatched.
- Where supported, compare desired version/value with observed target version/value and time, identify divergence and ownership, and design bounded reconciliation and escalation. Where readback is absent, make that limitation explicit instead of inventing proof.
- Test duplicate, out-of-order and delayed delivery, target offline/reconnect, old client compatibility, failed/late acknowledgement and stale configuration. Runtime acceptance requires evidence from the actual target at the relevant version; simulated replies and local tests have narrower meaning.

Investigation is read-only unless an explicit task authorizes mutation. Apply the target system's own authorization, audit and operational constraints before changing configuration, replaying commands or clearing state.
