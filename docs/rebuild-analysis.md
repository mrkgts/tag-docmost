# Docmost → TAG KB: Requirements & Rebuild Analysis

> Scope of this document: analyse the **original Docmost** application that still forms the
> base of the TAG fork, extract its business & functional requirements, critique the
> architecture, propose an *optimized* requirement set, and lay out a realistic strategy
> for replacing/modernising it — as opposed to the TAG-custom layer (`knowledge-agent`,
> `kb-steward`, `kb-qa`, `kb-gaps`, AI/MCP) which sits on top and is out of scope here except
> where it constrains the base.

_Author: analysis pass, 2026-07-07. Status: for decision._

---

## 0. TL;DR / Reality check

The "original Docmost" is a **mature ~107,000-LOC TypeScript product** (server ~42.3k LOC / 437 files,
client ~65k LOC / 665 files), whose hardest component — **real-time collaborative editing** on Yjs CRDTs
via Hocuspocus — already works. A big-bang from-scratch rewrite is a multi-engineer, multi-month effort
that would risk regressing collaboration, permissions, and migration integrity while discarding both the
proven base and the TAG-custom layer built on it.

**Recommendation:** do **not** big-bang rewrite. Adopt a **strangler-fig, module-by-module modernisation**
of the specific weak points identified in §6, keeping the collaborative core and DB intact. Details in §8.

---

## 1. System overview

| Layer | Technology | Notes |
|-------|-----------|-------|
| Client | React 18, Mantine 8, TipTap, Yjs, Jotai, React Query, React Router 7 | SPA, 665 files |
| Server | NestJS 11, Fastify, Kysely (Postgres), BullMQ (Redis), CASL | 437 files |
| Realtime | Hocuspocus server + Yjs; Socket.IO gateway for presence/awareness | `collaboration/` |
| Storage | Local disk **or** S3/MinIO (pluggable) | `integrations/storage` |
| Auth | JWT, Passport, Google OAuth, SAML, (EE) LDAP/OIDC, MFA, SCIM | `core/auth`, `ee/` |
| Async | BullMQ queues: mail, export, import, attachment indexing, notifications | `integrations/queue` |
| DB | PostgreSQL, ~38 tables, 52 Kysely migrations | `database/` |

### Domain model (entities, from the schema)
Workspaces → Users / Groups / GroupUsers → Spaces → SpaceMembers → Pages (tree) → PageHistory,
Backlinks, Comments, Attachments, Favorites, Watchers, Labels/PageLabels, Shares (public),
PagePermissions / PageAccess (EE), PageVerifications/Verifiers (EE), Templates (EE),
Transclusions, plus platform tables: AuthProviders/AuthAccounts, UserMfa, ApiKeys, ScimTokens,
Notifications, Audit, Billing, FileTasks, UserSessions. **TAG-custom:** AiChats/AiChatMessages,
knowledge-agent, kb-qa embeddings, ka-approval, kb-audit, kb-knowledge-gaps.

---

## 2. Business requirements (BR)

| ID | Requirement |
|----|-------------|
| BR-1 | Provide a self-hostable, multi-tenant **knowledge base / wiki** for an organisation. |
| BR-2 | Let teams **co-author** documents in real time without conflicts or lost edits. |
| BR-3 | Organise knowledge into **spaces** with per-space membership and role-based access. |
| BR-4 | Support **hierarchical pages** (unlimited nesting) with rich content and attachments. |
| BR-5 | Enable **discovery**: full-text search, backlinks, favorites, recent, labels. |
| BR-6 | Support **collaboration workflows**: comments, mentions, notifications, watchers. |
| BR-7 | Allow controlled **external sharing** (public links) and **import/export** (MD, HTML, DOCX, PDF, Confluence). |
| BR-8 | Enforce **security & governance**: SSO/MFA, audit trail, granular permissions, retention. |
| BR-9 | Be **operable & portable**: Docker deploy, pluggable storage, i18n, telemetry-optional. |
| BR-10 | Serve as the substrate for **TAG AI knowledge features** (agent, Q&A, steward, gap analysis). |

---

## 3. Functional requirements (FR) — by capability

Legend: **[C]** core/original Docmost · **[E]** currently EE-gated (now unlocked in this fork) · **[T]** TAG-custom.

### 3.1 Identity, tenancy & access
- FR-1 **[C]** Workspace signup/setup; user invitation, join, roles (owner/admin/member).
- FR-2 **[C]** Auth: email+password, JWT sessions, password reset, email verification.
- FR-3 **[E]** SSO: Google OAuth, SAML, OIDC, LDAP; enforce-SSO; allowed domains.
- FR-4 **[E]** MFA (TOTP) + enforce-MFA; **[E]** SCIM user/group provisioning.
- FR-5 **[C]** Groups; group-based space membership.
- FR-6 **[C/E]** Authorization via CASL: space roles (admin/writer/reader) **[C]**; page-level permissions **[E]**.
- FR-7 **[E]** API keys (user + workspace scope), admin restriction.

### 3.2 Content authoring & collaboration
- FR-8 **[C]** Rich text editor (TipTap): headings, lists, tables, code, callouts, math, diagrams (drawio/excalidraw), embeds, mentions, media.
- FR-9 **[C]** **Real-time multi-user editing** with presence/cursors (Yjs + Hocuspocus); offline-tolerant merge.
- FR-10 **[C]** Page tree CRUD: create/move/reorder/nest, drag-drop, breadcrumb.
- FR-11 **[C]** Page history/versioning; diff & restore.
- FR-12 **[C]** Attachments/media upload to disk or S3; inline images/files.
- FR-13 **[C]** Comments (inline + thread); **[E]** comment resolution; **[E]** viewer comments.
- FR-14 **[C]** Mentions → notifications; watchers; favorites.
- FR-15 **[C]** Backlinks & **[C]** transclusions (embed page/block into another).
- FR-16 **[E]** Templates (reusable page scaffolds); **[E]** page verification/approval workflow.

### 3.3 Discovery & organisation
- FR-17 **[C]** Full-text search (Postgres) across pages/titles/attachments; **[E]** attachment content indexing.
- FR-18 **[C]** Labels/tags; filter & browse.
- FR-19 **[C]** Home/recent/favorites dashboards.

### 3.4 Sharing, import/export, governance
- FR-20 **[C]** Public share links (page/space, optional password, indexable toggle).
- FR-21 **[C]** Export: Markdown, HTML; **[E]** PDF export (Gotenberg).
- FR-22 **[C/E]** Import: Markdown/HTML/DOCX; **[E]** Confluence/PDF import.
- FR-23 **[E]** Audit log; **[E]** trash retention policy; **[E]** disable-public-sharing / sharing controls.
- FR-24 **[C]** Notifications (in-app + email) via queue.

### 3.5 Platform & ops
- FR-25 **[C]** Multi-tenant workspace isolation; **[C]** i18n (Crowdin); **[C]** health checks; **[C]** telemetry (opt-out).
- FR-26 **[C]** Background jobs (BullMQ): mail, export, import, indexing, cleanup.
- FR-27 **[C]** Pluggable object storage (local/S3/MinIO).

### 3.6 TAG-custom (context, not for replacement)
- FR-T1 **[T]** Knowledge Agent (AI authoring/synthesis over the KB) + MCP bridge.
- FR-T2 **[T]** Ask-KB RAG Q&A over embeddings; **[T]** Steward Rounds; **[T]** Maker-Checker approval; **[T]** Knowledge-Gap backlog.

---

## 4. Non-functional requirements (NFR)

- **NFR-1 Consistency:** concurrent edits must converge (CRDT), never silently lose writes.
- **NFR-2 Latency:** editor keystroke→broadcast p95 < 150 ms LAN; search < 300 ms typical.
- **NFR-3 Scale:** thousands of pages/workspace; dozens of concurrent editors/doc.
- **NFR-4 Security:** tenant isolation, least-privilege, encrypted secrets, auditable admin actions.
- **NFR-5 Portability:** single `docker compose up`; no managed-cloud lock-in.
- **NFR-6 Data safety:** migrations reversible; backups; no destructive defaults.
- **NFR-7 Extensibility:** custom features (AI) add modules without forking core editor.
- **NFR-8 Observability:** structured logs, health, queue metrics.

---

## 5. Architecture assessment — strengths

1. **Right core choice:** Yjs/Hocuspocus for collaboration is the industry-correct approach; rebuilding it is the last thing you'd want to do.
2. **Clean module boundaries** on the server (NestJS feature modules) — the TAG features slotted in without touching core, which validates the seams.
3. **Kysely + explicit migrations** → type-safe SQL, no ORM magic, transparent schema evolution.
4. **Pluggable storage/auth/queue** already abstracted.
5. **CASL** gives a single, testable authorization model.

## 6. Architecture assessment — weaknesses & "build it better"

| # | Weakness | Better approach |
|---|----------|-----------------|
| W-1 | **License/entitlement indirection** — feature gates via `require()` of a non-shipped `ee/` folder that silently throws (the very bug that hid features). Fragile, opaque. | Replace with an explicit, typed feature-flag config (env/DB-backed), no dynamic `require`, fail-loud. *(Partly done: we hard-unlocked it. Formalise into a config module.)* |
| W-2 | **Entitlement cached in `localStorage` atom** → stale UI after server changes (needed the hard-refresh). | Move to a React Query source of truth with proper invalidation; drop the persisted atom or add a version key. |
| W-3 | **Search is Postgres `tsvector` only** — weak ranking, no semantic search; attachment indexing bolted on. | Unify lexical + vector (you already have kb-qa embeddings) into one hybrid search service; consider `pgvector` + RRF fusion. Removes duplicate indexing paths. |
| W-4 | **Client is 65k LOC / 665 files** with feature-folder sprawl and mixed state (Jotai + React Query + local). | Consolidate server-state on React Query, UI-state on Jotai, delete overlaps; codemod feature folders to a consistent shape. Incremental, not rewrite. |
| W-5 | **Two realtime transports** (Hocuspocus + Socket.IO) to maintain. | Keep — but document the split (doc-sync vs presence/notifications) and centralise auth handshake; don't merge (risk > reward). |
| W-6 | **EE/core split baked into folders & LICENSE** creates legal + maintenance ambiguity for a self-host that uses those features. | Decide policy (see §8.4): either treat unlocked-EE as accepted, or clean-room reimplement the few features you actually use into core-licensed modules. |
| W-7 | **PDF/DOCX/Confluence import & PDF export need external services** (Gotenberg) — heavy ops surface. | Make these optional, lazy, feature-flagged; degrade gracefully when the sidecar is absent. |
| W-8 | **Billing/Stripe tables & code** are dead weight for self-host. | Exclude from the build via feature flag; keep migrations but never load the module. |
| W-9 | **No automated test signal surfaced** for core flows (permissions, collab merge). | Add a thin but high-value test ring: CASL rules, page-move permission, share access, migration up/down. |

---

## 7. Optimized requirements (prioritised)

Re-cut of the requirements for a *self-hosted TAG* deployment — dropping cloud/billing, folding in the §6 fixes. MoSCoW.

**Must**
- All of §3.1–3.4 marked **[C]**, plus **[E]** features TAG uses: page permissions, MFA, SSO (as needed), audit, templates, retention, API keys.
- W-1/W-2: deterministic, fail-loud feature flags + non-stale entitlement.
- W-3: single hybrid search service (lexical + embeddings).
- NFR-1/4/6 (consistency, security, data safety).

**Should**
- W-4 client state consolidation; W-9 core test ring; W-7 graceful degradation of sidecar features.

**Could**
- W-5 realtime handshake centralisation; unify export pipeline.

**Won't (for self-host)**
- Stripe billing, cloud trial/plan machinery, multi-region — drop from build (W-8).

---

## 8. Rebuild / replacement strategy

### 8.1 Why not a big-bang rewrite
- ~107k LOC, 52 migrations, live CRDT collaboration and a working TAG AI layer on top.
- The 20% that's genuinely hard (collab, permissions, migrations) is exactly the 20% a rewrite most easily breaks.
- Opportunity cost: months to reach parity before any *new* value.

### 8.2 Recommended: strangler-fig modernisation
Keep the DB + collaborative core; replace weak modules one at a time behind stable interfaces, shipping continuously:

1. **Phase 0 — Debloat (days):** feature-flag out Stripe/billing/cloud; formalise the feature-flag module (fixes W-1/W-2/W-8). Low risk, immediate clarity. *(Builds directly on the license unlock already committed.)*
2. **Phase 1 — Search (1–2 wk):** ship the hybrid search service (W-3), retire the bolt-on attachment indexer.
3. **Phase 2 — Client hardening (1–2 wk):** state consolidation + core test ring (W-4/W-9).
4. **Phase 3 — Ops surface (1 wk):** graceful sidecar degradation, export unification (W-7).
5. **Phase 4 — Licensing cleanup (scoped):** per §8.4 decision.

Each phase is independently shippable and reversible.

### 8.3 If a true rewrite is nonetheless wanted
Only sane form is **incremental extraction to a clean core** ("Docmost-lite"): stand up a new NestJS core with the same Postgres schema, port modules behind the same REST/WS contracts, run old & new side-by-side per route. Still months; still keeps the schema and collab. There is no responsible "rewrite from zero" path for this app.

### 8.4 Licensing decision (must be made, not assumed)
The `ee/` features carry a Docmost Enterprise Edition licence. We have *unlocked* them (grant-all in `LicenseCheckService`). Options:
- **(a) Accept** for internal self-host and move on.
- **(b) Clean-room reimplement** only the EE features TAG actually uses (likely: page permissions, audit, templates, retention) into AGPL/core-licensed modules and delete the `ee/` originals.
- **(c) Do without** the EE features not needed.

This is a business/legal call for TAG, not a code decision.

---

## 9. Recommended next action
Start with **Phase 0 (debloat + real feature-flag module)** — it's the natural, low-risk continuation of the license unlock already committed, it removes dead cloud/billing weight, and it makes every later phase cleaner. Await direction on §8.4 before touching `ee/` code.
