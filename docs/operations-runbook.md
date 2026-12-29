# Operations runbook (planning)

## Cloudflare D1 deploy gate

The checked-in `wrangler.toml` is a local-development template and deliberately contains the all-zero D1 placeholder. Cloudflare cannot deploy that binding: the API rejects it because no D1 database has that UUID. Run `npm run check:d1-deploy` before a manual Worker deploy; it fails early with this explanation instead of uploading assets first. A successful check only validates the UUID shape, not database existence or schema readiness.

The connected Cloudflare account was checked read-only on 2026-12-29 for a D1 database named `karo-local-test`; the API returned zero matches. No D1 resource was created and no deployment was attempted. A project owner must provision the intended D1 database, replace the placeholder with its returned UUID, apply migrations in the approved environment, then rerun the preflight. Until then, the full Better Auth and server-profile API cannot be deployed safely. Do not copy a made-up or local UUID into this configuration.

This document records the intended operational procedure for D12. It is a plan only; no backup job, R2 bucket, credential, or database has been created.

## Backup destinations and current gate

- **Local copy (planned no-payment path):** create scheduled, encrypted logical D1 exports from an owner-controlled environment and keep a copy independent of the Cloudflare account. The scheduler, cadence, retention period and notification channel are still open decisions. Do not store the encryption key beside the backup.
- **Cloudflare R2 (desired but blocked):** add an encrypted copy only after reliable operation without a payment method and without paid usage is verified under D04. Do not create or activate R2 as part of this plan. The currently published R2 free allowance (10 GB-month, 1 million Class A and 10 million Class B operations per month) is a usage allowance, not proof that account activation needs no payment method. Recheck official limits and prerequisites before any future use.
- **D1 Time Travel:** use as short-term recovery only. Current D1 Free documentation lists seven days of Time Travel; it is not an independent backup and does not replace exports.

## Planned run procedure

1. Start an export using a documented, supported D1 export method and capture a unique run ID and start time.
2. Encrypt the export before it is copied outside the owner-controlled environment. Keep the key separately with restricted access and a documented recovery copy.
3. Verify that the encrypted artifact is readable as a file, has a recorded size and checksum, and is stored in each currently enabled destination. Never log the key or plaintext private data.
4. Record success or failure, duration, destination, size/checksum and failure category. A missed schedule or failed verification must be visible to the owner; the notification mechanism is TBD and must not require an unapproved paid service.
5. Apply an approved retention policy and securely remove expired copies. Retention and deletion behavior remain to be decided before implementation.

## Planned restore drill

1. Select a recent artifact and verify its checksum before decrypting it in a restricted environment.
2. Restore to an isolated, non-production D1 database using the documented supported process. Do not overwrite production during a drill.
3. Check schema/migration compatibility, record counts, representative relational constraints, and application-level access/privacy invariants.
4. Reapply account and message deletions recorded after the backup timestamp, so a restore cannot reintroduce personal data that was subsequently deleted.
5. Record the artifact/run ID, restore duration, checks performed, issues and follow-up actions. Repeat on a regular cadence to be set before P0 and after material schema/backup changes.
6. For an actual incident, first preserve the current state where practical, identify the latest verified backup, restore in isolation, reconcile game/event state and post-backup deletions, then cut over only after integrity and privacy checks pass.

## Open operational details

- Backup cadence, retention, recovery point objective and recovery time objective.
- Approved owner-controlled scheduler and no-cost alert channel.
- Encryption format, key custody, recovery copy and rotation procedure.
- Supported D1 export/import commands and version/migration compatibility at implementation time.
- R2 feasibility within D04 and current Cloudflare account requirements.

## Free-limit and failure handling

Cloudflare Free quotas and service prerequisites can change. D1 storage, export/restore behavior, Time Travel retention and any future R2 operations must be checked against current official documentation before P0 and again before enabling a destination. Do not upgrade or enable a paid service to work around a limit. When a quota or prerequisite blocks a run, log the failure and keep the independent local copy path operational; report the blocked R2 copy as unmet rather than claiming backup coverage.
# P17 verification and operation boundary

Run the local suites with `node --test verification/*/*.test.mjs` and `npm run test:auth`. Browser scenarios in this workspace were run headlessly with Microsoft Edge at 1280×900 and 390×844; other browsers and real devices were not tested. No remote D1, Cloudflare production resource, deployment, scheduled backup, restore drill against production, or production secrets were used. Before any production operation, configure and verify the actual protected origin/session settings, migration process, monitoring, data retention, independent encrypted database backups, recovery keys, and restore procedure. The browser-local JSON backup is not a D1 backup.
