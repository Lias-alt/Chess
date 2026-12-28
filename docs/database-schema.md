# Database schema specification

Status: partially implemented local D1 foundation. Migrations 0001–0010 implement identity/profile/settings/invites/social, game/event/rating, puzzle/lesson/progress, notification, message, audit/report, admin role and one-time bootstrap state, plus unordered pending-friend-pair uniqueness and preferred profile modes. Better Auth schema is pinned at 1.7.32. Migrations have been tested from empty SQLite and with Wrangler local D1; none have been applied remotely. This schema maps to F01–F25 in [platform-spec.md](../platform-spec.md); tournament, club, achievement, opening repertoire and other later feature tables remain planned. D1 is the proposed durable relational store; active rooms may also use SQLite-backed Durable Object storage.

## Conventions and privacy

- `id`: random opaque 128-bit/UUID identifier; no sequential public identifiers.
- Time: UTC Unix milliseconds, integer, with one convention across app and DB.
- Booleans: integer 0/1 with checks. Enum strings use `CHECK` allowlists.
- Private tables have no public SQL/API exposure. All reads pass an authorization service.
- Use explicit `ON DELETE` policy; account deletion anonymizes/deletes user content according to retention rules. Audit/security records may retain minimal pseudonymous metadata where required.
- Foreign keys enabled/verified in runtime and tests. Writes that change multiple D1 rows use a transaction/batch where supported.

## Implemented identity and auth tables

`migrations/0004_better_auth_schema.sql` defines Better Auth's lowercase `user`, `account`, `session`, `verification` and `rateLimit` tables. `app_users.auth_user_id` is the one-to-one bridge to `user.id`; the bridge uses the same opaque ID as `app_users.id`. `profiles` and `user_settings` reference `app_users`. Better Auth owns credential/session operations. Migration 0007 adds `app_users.role` (`member` by default, `admin`) and singleton `admin_bootstrap_state` with unique first-invite claim fields and one-time admin claim state. Admin mutations are written to `audit_events`; invite bearer values are never stored in listings or audit metadata.

## Target domain model

The following table describes the full target F01–F25 model. These conceptual `users` references map to `app_users` in implemented migrations. Rows for later features are planning contracts and do not imply that their SQL tables or APIs are already implemented.

| Table | Columns (PK **bold**, FK → target) | Constraints / indexes |
|---|---|---|
| `users` | **id**, normalized_username, username_display, email_private, status, created_at, updated_at, deleted_at | unique normalized_username; unique normalized email if email identity chosen; status check; index status/created_at |
| `auth_accounts` | **id**, user_id → users, provider, provider_account_id, password_hash nullable, created_at | unique(provider, provider_account_id); unique provider credential per policy; auth adapter may own/replace table |
| `sessions` | **id**, user_id → users, token_hash, expires_at, created_at, last_seen_at, revoked_at, device_label | unique token_hash; index(user_id, expires_at); store hashes only if app-owned; otherwise Better Auth schema |
| `invites` | **id**, token_hash, created_by → users nullable, intended_email_hash nullable, max_uses, uses, expires_at, revoked_at, created_at | unique token_hash; check uses≤max_uses; index(expires_at, revoked_at); never store raw bearer token |
| `profiles` | **user_id** → users, display_name, avatar_key nullable, bio, locale, visibility, show_presence, created_at, updated_at | visibility check; public projection excludes email/session fields; index visibility/display_name if search |
| `user_settings` | **user_id** → users, settings_json, schema_version, updated_at | validate allowed keys server-side; one row/user |
| `friendships` | **id**, requester_id → users, addressee_id → users, status, created_at, updated_at | `requester_id<>addressee_id`; normalized pair uniqueness via `user_pair_low/high`; status check; partial index for pending incoming/outgoing |
| `blocks` | **blocker_id** → users, **blocked_id** → users, created_at, reason_code nullable | composite PK; no self-block; unique pair; index blocked_id; block overrides message/challenge/friend visibility |
| `messages` | **id**, conversation_id → conversations, sender_id → users, client_message_id, body, created_at, edited_at nullable, deleted_at nullable, purge_after | D11: purge_after=created_at+90 days; unique(sender_id,client_message_id); max body length; index(conversation_id,created_at,id), (purge_after,deleted_at) |
| `conversations` | **id**, kind, created_at, last_message_at | private 1:1 initially; no public member enumeration |
| `conversation_members` | **conversation_id** → conversations, **user_id** → users, role, joined_at, muted_until, last_read_message_id nullable | composite PK; index(user_id, muted_until); enforce block and membership in API |
| `notifications` | **id**, user_id → users, type, entity_type, entity_id, payload_json, created_at, read_at, expires_at | index(user_id, read_at, created_at); idempotency key unique for generated notices; no secrets in payload |

## Play, games and ratings

| Table | Columns | Constraints / indexes |
|---|---|---|
| `variant_rulesets` | **variant_id**, **ruleset_version**, display_name, status, notation_profile, created_at | Composite PK; initial row is `standard`; APIs select only active rows; retired versions remain readable for stored games and cannot reinterpret history. |
| `time_control_configs` | **config_id**, version, label, category (bullet/blitz/rapid/classical/custom), base_ms, increment_ms, rated_allowed, casual_allowed, active, created_at | Unique(version,category,label,base_ms,increment_ms); base 30,000–10,800,000 ms; increment 0–60,000 ms; checks for booleans; versioned to preserve game interpretation |
| `game_challenges` | **id**, creator_id → users, opponent_id → users nullable, club_id → clubs nullable, visibility, rated, time_control_config_id → time_control_configs, time_control_version, variant_id, ruleset_version, initial_fen, status, expires_at, created_at, accepted_at | positive bounds inherited and revalidated from immutable config version; rated requires rated_allowed; status enum; access limited to participants/invitees; index(status, expires_at) |
| `match_tickets` | **id**, user_id → users, mode, variant_id, ruleset_version, rated, time_control_config_id → time_control_configs, time_control_version, created_at, expires_at, status, idempotency_key | unique(user_id, idempotency_key); one active ticket/user via partial unique index; rated requires rated_allowed; index(status, pool, created_at) |
| `games` | **id**, white_id → users, black_id → users nullable for bot, mode, variant_id, ruleset_version, rated, time_control_config_id → time_control_configs, time_control_version, rating_pool nullable, base_ms, increment_ms, initial_fen, final_fen, pgn_text nullable, room_id, status, result, termination, started_at, ended_at, archived_at | white<>black when both; status/result checks; immutable time-control/variant/ruleset version; base 30,000–10,800,000 ms; increment 0–60,000 ms; unique room_id; history indexes |
| `game_shares` | **id**, game_id → games, shared_by → users, created_at, revoked_at, scope | Scope limited to invited-group membership; only participants may share/revoke; index(game_id,revoked_at); no public bearer URL |
| `game_events` | **game_id** → games, **sequence**, event_id, actor_id → users nullable, event_type, payload_json, server_time | composite PK(game_id, sequence); unique(game_id,event_id); append-only; index(event_type,server_time) only if operational query requires |
| `game_analysis` | **id**, game_id → games nullable, owner_id → users, source, initial_fen, pgn_text, annotations_json, engine_version nullable, depth nullable, created_at, updated_at, visibility | index(owner_id,updated_at); unique optional named analysis key; owner/visibility auth |
| `rating_pools` | **user_id** → users, **pool_key**, rating, deviation, volatility, games_count, last_rated_at nullable, provisional, algorithm_version, updated_at | composite PK; bounds checks; only Bullet/Blitz/Rapid/Classical keys; private group only |
| `rating_events` | **id**, game_id → games, user_id → users, pool_key, before_rating, after_rating, before_deviation, after_deviation, before_volatility, after_volatility, algorithm_version, config_version, event_kind, created_at, correction_of nullable → rating_events | unique(game_id,user_id,pool_key,event_kind); index(user_id,pool_key,created_at); append-only; corrections reference earlier event |
| `game_reports` | **id**, game_id → games, reporter_id → users, category, details, status, created_at, resolved_by → users nullable, resolution | one report per reporter/game/category (or explicit repeat policy); index(status,created_at) |

`room_id` identifies a DO name derived from a random game ID; never accept arbitrary room IDs without verifying the D1 game and participant membership. `game_events` should retain only enough data for replay/audit and not chat or private profile data.

## Learning, puzzles and openings

| Table | Columns | Constraints / indexes |
|---|---|---|
| `content_sources` | **id**, source_name, source_url, author_or_holder, license_id, license_version, terms_url, attribution_text, review_status, reviewed_by → users nullable, reviewed_at nullable, content_hash, imported_at, disabled_at nullable, replacement_source_id nullable → content_sources | review_status allowlist; publish/import blocked unless approved; unknown license never approved; source can be disabled/replaced |
| `puzzles` | **id**, source_id nullable → content_sources, author_id → users nullable, provenance_kind, fen, solution_json, themes_json, difficulty, explanation, active, created_at, updated_at | own/external provenance required; difficulty range; index(active,difficulty); validate FEN/solution before publish |
| `puzzle_attempts` | **id**, user_id → users, puzzle_id → puzzles, mode, outcome, duration_ms, hints_used, started_at, completed_at, idempotency_key | unique(user_id,idempotency_key); index(user_id,completed_at), (puzzle_id,completed_at); outcome check |
| `puzzle_ratings` | **user_id** → users, **pool_key**, rating, deviation nullable, games_count, updated_at | composite PK; distinct rated/rush/battle pools |
| `rush_runs` | **id**, user_id → users, mode, started_at, ended_at, score, mistakes, seed, status, duration_ms | index(user_id,mode,score desc); server validates completion; status check |
| `rush_run_items` | **run_id** → rush_runs, **ordinal**, puzzle_id → puzzles, outcome, elapsed_ms | composite PK; sequence order immutable |
| `puzzle_battles` | **id**, room_id, white/side A user → users, side B user → users, status, start_at, end_at, duration_ms, result, seed | unique room_id; participant distinct; index(status,start_at) |
| `battle_scores` | **battle_id** → puzzle_battles, **user_id** → users, correct_count, wrong_count, finished_at | composite PK; nonnegative counters |
| `courses` | **id**, slug, title, description, source_id nullable → content_sources, author_id → users nullable, provenance_kind, visibility, version, status | unique slug+version; review required for external published content |
| `lessons` | **id**, course_id → courses, ordinal, title, prerequisites_json, content_version, status | unique(course_id,ordinal); index(course_id,status) |
| `lesson_steps` | **id**, lesson_id → lessons, ordinal, step_type, content_json, position_fen, expected_moves_json, feedback_json | unique(lesson_id,ordinal); validate types/position |
| `lesson_progress` | **user_id** → users, **lesson_id** → lessons, state, current_step, score nullable, started_at, completed_at, updated_at | composite PK; index(user_id,state,updated_at) |
| `opening_entries` | **id**, canonical_name, eco_code nullable, aliases_json, description, source_id nullable → content_sources, author_id → users nullable, provenance_kind, visibility | index(eco_code,canonical_name); legal content/licensing required |
| `opening_lines` | **id**, opening_id → opening_entries, parent_line_id nullable → opening_lines, san, uci, fen_after, side_to_move, ordinal | index(opening_id,parent_line_id,ordinal); validate transitions |
| `repertoires` | **id**, owner_id → users, name, color, visibility, created_at, updated_at | index(owner_id,updated_at) |
| `repertoire_lines` | **repertoire_id** → repertoires, **opening_line_id** → opening_lines, notes, priority, review_due_at | composite PK; index(repertoire_id,review_due_at) |
| `opening_game_sources` | **id**, dataset_name, source_url, license_id/version, rights_review_status, attribution, imported_at, data_version | required provenance and review; no unlicensed game dump; source may be disabled/replaced |
| `opening_position_stats` | **source_id** → opening_game_sources, **position_key**, games_count, white_wins, draws, black_wins, updated_at | composite PK; nonnegative counts; only derived from approved licensed data; never automatically from private games |

## Clubs, events, achievements and operations

| Table | Columns | Constraints / indexes |
|---|---|---|
| `clubs` | **id**, slug, name, about, visibility, created_by → users, created_at, archived_at | unique slug; visibility check |
| `club_memberships` | **club_id** → clubs, **user_id** → users, role, status, joined_at, invited_by → users nullable | composite PK; role/status checks; index(user_id,status), (club_id,role,status) |
| `club_invites` | **id**, club_id → clubs, token_hash, created_by → users, expires_at, uses, max_uses, revoked_at | unique token_hash; index(club_id,expires_at) |
| `club_posts` | **id**, club_id → clubs, author_id → users, title, body, visibility, created_at, edited_at, deleted_at | index(club_id,created_at); member authorization |
| `tournaments` | **id**, owner_id → users, club_id nullable → clubs, name, format, variant, rated, base_ms, increment_ms, status, join_opens_at, starts_at, ends_at, settings_json, version | format/status check; index(status,starts_at), (club_id,status); settings schema validation |
| `tournament_entries` | **tournament_id** → tournaments, **user_id** → users, seed_rating, status, joined_at, withdrawn_at | composite PK; one active entry/user; index(tournament_id,status,seed_rating) |
| `tournament_rounds` | **id**, tournament_id → tournaments, round_no, status, started_at, ended_at | unique(tournament_id,round_no) |
| `tournament_pairings` | **id**, round_id → tournament_rounds, board_no, white_id → users nullable, black_id → users nullable, game_id → games nullable, result, bye, version | unique(round_id,board_no); no duplicate player within round; bye constraint; unique(game_id) |
| `club_challenges` | **id**, source_club_id → clubs, target_club_id → clubs, created_by → users, activity, status, expires_at, settings_json | source<>target; index(target_club_id,status,expires_at) |
| `achievement_definitions` | **id**, slug, title, description, rule_version, rule_json, visibility, active | unique slug; rule engine accepts declarative allowlisted rules only |
| `user_achievements` | **user_id** → users, **achievement_id** → achievement_definitions, unlocked_at, progress_json, source_event_id | composite PK; unique(user_id,source_event_id,achievement_id) |
| `streaks` | **user_id** → users, **streak_type**, current_count, best_count, last_qualifying_date, timezone, updated_at | composite PK; date rollover tested |
| `admin_roles` | **user_id** → users, **role**, granted_by → users, granted_at, revoked_at | composite PK; no self-grant; all changes audited |
| `audit_events` | **id**, actor_id → users nullable, action, entity_type, entity_id, result, reason_code, request_id, created_at | append-only; index(entity_type,entity_id,created_at), (actor_id,created_at); exclude auth secrets/body content |
| `abuse_reports` | **id**, reporter_id → users, target_type, target_id, category, details, status, assigned_to → users nullable, created_at, resolved_at | index(status,created_at); access restricted to admin and reporter’s receipt |
| `report_evidence` | **id**, report_id → abuse_reports, message_id → messages nullable, encrypted_excerpt, scope_json, created_at, purge_after, accessed_at nullable, accessed_by → users nullable | Minimum report-scoped excerpt; read access only to assigned handler; every access audited; purge by case deadline unless legal hold applies |
| `outbox_events` | **id**, type, entity_id, payload_json, created_at, claimed_at, delivered_at, attempts, idempotency_key | unique idempotency key; index(delivered_at,created_at); supports reliable notifications |

## Relationship and lifecycle rules

1. `users` owns profile/settings; account private identifiers are never joined into public responses.
2. **D05:** only `standard` is enabled initially. Store an immutable versioned variant/ruleset identifier; all move validation and notation route through that ruleset interface. Adding Chess960 later requires an independent ruleset module and compatibility tests; it must not reinterpret existing standard games.
3. `games` link participants; `game_events` are immutable and `rating_events` reference only finalized rated games.
4. Friendship is a directed request represented as one canonical unordered pair with requester/addressee roles. Block records supersede friendship and suppress profile discovery/messages/challenges.
5. D1 stores room metadata; DO storage stores live snapshot/events. Finalization writes one idempotent terminal event and an outbox item. A reconciler repairs projection gaps from durable DO evidence.
6. Content rows require provenance/license before status becomes published. Deletion of a content item with attempts/progress should deactivate/tombstone, not silently rewrite history.
7. Tournament round/pairing writes are version-checked and serialized by its coordinator DO. A player cannot have two pairings in the same round.
8. **D03:** deletion removes personal profile fields, sessions, private conversations/messages, friendship/block/share links and user-specific statistics. The current migration trigger deletes a whole private conversation when a member account is deleted. Game rows and rating event rows can survive with participant/user FKs set to NULL; this removes direct account links but is not yet a complete application-level anonymization/deletion workflow, so that workflow must still decide whether each game is safe to retain or should be deleted. Do not retain a reversible pseudonym map. Legal deletion requirements override archive or analytics continuity.
9. **D07:** update both players’ same-mode pools from the finalized rated human result as one idempotent logical operation. Record algorithm/config version and all before/after Glicko-2 state. No rating event for Casual, bot, aborted or invalid games. Inactivity handling must be deterministic and tested; never silently rewrite historical rating events.

## Must-have indexes / constraints review

In addition to table-local indexes: active match ticket partial unique by user; pending challenge expiry index; game history composite by participant and end time; conversation timeline; notification unread timeline; puzzle selection by active/difficulty/theme; tournament active standings by event; event replay index by room sequence. Add query-plan review for every list endpoint. Do not index every JSON field or low-cardinality enum without measured query need.

## Open schema decisions

- **D03 decided:** participant-only games; explicit group-scoped voluntary share; profiles limited to invited group and privacy settings; delete personal data/messages; retain only fully anonymized games with every deleted-account link removed, otherwise delete; legal requirements override statistics.
- **D05 decided:** standard chess only initially; variant IDs and separate ruleset modules must support future variants without changing existing game interpretation.
- **D02 decided:** Better Auth + D1. Better Auth's `user` table is the identity source; `app_users.auth_user_id` maps one-to-one to its `user.id`, with the same value used as the app user ID. `profiles` and `user_settings` remain separate. No mail service is selected; reset endpoints are disabled until an audited, expiring reset flow has a safe delivery channel and revokes sessions.
- Whether D1 enforces all FKs for deployed connection settings; add integration verification.
- Retention window for raw game events, messages, audit events and reports; account deletion vs. opponent archive semantics.
- Store PGN inline until size/backup evidence justifies R2. Never store password/session raw tokens or invite bearer tokens.
- Opening explorer dataset, source/data provenance, and any future separately approved opt-in use of private games. D14 rules out automatic use of private games for shared opening statistics.
