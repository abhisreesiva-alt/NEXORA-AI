export const AGENT_WORKFLOW_MARKDOWN = `# AGENT_WORKFLOW.md — Nexora-AI (Level 1 Submission)

## 1. Project Identity & Hard Guardrails
- **Project Name:** Nexora-AI — Level 1: Detection and Root Cause Diagnosis
- **Mission:** Observe and detect anomalies from live platform telemetry, investigate evidence via strictly read-only tools, and diagnose the root cause with calibrated confidence and cited proof.
- **Core Rule (Non-Negotiable):** Strictly **read-only** against every system investigated. No INSERT, UPDATE, DELETE, restart, rollback, or shell mutations.
- **Stack:** React + TypeScript + Express (with read-only REST APIs) + Google Gemini (\`@google/genai\` Interactions API)
- **Secrets Rule:** \`GEMINI_API_KEY\` lives strictly in server-side \`.env\` (gitignored). Never expose keys in frontend code or commit them to GitHub.

## 2. Hardcoded LLM Efficiency Rules
1. **Tier 0 Math Gate:** Healthy traffic (0 anomalies) never calls an LLM — \`0 tokens\`.
2. **Smart Model Routing with Automatic Failover:**
   - **Tier 1 (Default):** \`gemini-3.5-flash-lite\` (~1.3–5.7s live synthesis, generous free-tier quota).
   - **Tier 2 (Complex Escalation):** \`gemini-helium\` (\`thinking_level: "high"\`) only when confidence < 72% or >= 3 anomaly events exist — auto-fails over to \`gemini-3.5-flash-lite\` on \`429\` quota errors.
   - **Banned Deprecated Models:** Never use \`gemini-1.5-*\`, \`gemini-2.0-*\`, or \`gemini-pro\`.
3. **Fingerprint Caching:** FNV-1a fingerprint key over \`(component, sorted anomaly metrics, severity, rounded z-buckets)\` with 15-min TTL + in-flight request coalescing.
4. **Context Compression:** Send only the compact Evidence Packet (~250–400 tokens) — never raw 500-row series.
5. **Citation Gate:** Server validates every returned \`cited_evidence_ids\` entry against real \`E1..En\` records before returning.
6. **Rate Limit & Explicit Fallback:** Token-bucket cap (12 req/min) + bounded retries. On upstream failure, return transparent deterministic fallback with exact error reason.

## 3. Phased Execution Roadmap
- [x] **Milestone 1:** Seeded live telemetry generator + live stream + CSV/JSON upload + external \`POST /api/ingest\` webhook
- [x] **Milestone 2:** Dual anomaly detector (Robust MAD Z-Score + Multivariate L2 Drift Score)
- [x] **Milestone 3:** Structurally read-only Tool Gateway (client + server HTTP 403 guard) and immutable Audit Log
- [x] **Milestone 4:** 3-Agent pipeline (Signal Analyst -> Evidence Investigator -> Causal Root Cause Diagnostician)
- [x] **Milestone 5:** Live Gemini Interactions API routing (\`gemini-3.5-flash-lite\` default + \`gemini-helium\` escalation), caching, compression, citation validator
- [x] **Milestone 6:** Interactive SRE dashboard (What/Where/Why, 5-stage Agent Trace, 6 charts, topology graph, audit log, evaluation benchmark, history search, exports)
- [ ] **Milestone 7:** Push clean GitHub repo using the README tab & share link on Unstop
- [ ] **Milestone 8:** Build presentation deck using the Presentation Outline tab & submit before 24 Dec 2026, 11:59 PM IST

## 4. Decision Log
| Date | Decision | Rationale |
| :--- | :--- | :--- |
| 2026-12-22 | Math-first, LLM-second pipeline | Eliminates hallucinated root causes and cuts token spend by 84–97% |
| 2026-12-22 | Switch Tier 1 default to \`gemini-3.5-flash-lite\` | Verified live ~1.3–5.7s response vs 20/day free-tier 429 on \`gemini-helium\` |
| 2026-12-22 | Gateway + HTTP 403 read-only enforcement | Proves zero side effects in both client gateway and backend server routes |
| 2026-12-22 | Add \`POST /api/ingest\` live webhook endpoint | Allows external monitoring tools to push abnormal signals read-only |
| 2026-12-22 | Interactive citation validator | Guarantees every AI claim traces to real verified evidence IDs (E1..En) |

## 5. Agent Operating Protocol
1. Read \`AGENT_WORKFLOW.md\` before every coding milestone.
2. Check off \`[x]\` only after automated tests pass and live UI behavior is verified.
3. Log architectural changes inside the Decision Log table above.
`;

export const GITHUB_README_MARKDOWN = `# Nexora-AI — Level 1: Detection and Root Cause Diagnosis

An AI agentic observability workflow that takes abnormal signals from a live data platform (live stream, CSV/JSON upload, or \`POST /api/ingest\` webhook), investigates verified evidence through a **strictly read-only gateway**, and diagnoses **what went wrong, where, and why** with calibrated confidence and cited proof.

## Architecture Overview

\`\`\`text
[ Live Stream | CSV/JSON Upload | POST /api/ingest ]
                        |
                        v
        [ Read-Only Tool Gateway + HTTP 403 Guard ]
        (whitelisted reads only · immutable audit trail)
                        |
                        v
      [ Stage 1: Observe & Detect (Deterministic) ]
      (Robust MAD Z-Score + Multivariate L2 Drift Score)
                        |
                        v
         [ Stage 2: 3-Agent Investigation ]
   Signal Analyst -> Evidence Investigator -> Causal Diagnostician
                        |
                        v
   [ Stage 3: High-Efficiency Gemini Synthesis ]
   Tier 0: Math Gate (0 tokens on healthy traffic)
   Tier 1: gemini-3.5-flash-lite (fast structured JSON)
   Tier 2: gemini-helium (escalation, auto-failover on 429)
   + Fingerprint Cache + Citation Gate Validator
\`\`\`

## Key Safeguards
- **Read-only by construction:** Client \`ReadOnlyGateway\` exposes only read functions (\`get_metrics\`, \`get_logs\`, \`get_service_topology\`, \`get_anomaly_events\`). Any mutation attempt hits \`WRITE_BLOCKED\` (and HTTP \`403\` on \`POST /api/audit/test-write-block\`).
- **Zero-hallucination citation gate:** Every \`cited_evidence_ids\` value returned by Gemini is checked server-side against real \`E1..En\` records.
- **Server-only secrets:** \`GEMINI_API_KEY\` is read strictly on the Express server and never exposed to the browser.

## API Endpoints
| Method | Route | Purpose |
| :--- | :--- | :--- |
| \`GET\` | \`/api/health\` | Server status, read-only flag, Gemini configuration check |
| \`GET\` | \`/api/efficiency\` | Session token savings, cache hits, Tier 0 bypass count |
| \`POST\` | \`/api/diagnose\` | Smart-routed Gemini structured JSON diagnosis with caching |
| \`POST\` | \`/api/ingest\` | External read-only webhook ingestion for live telemetry payloads |
| \`GET\` | \`/api/incidents\` | Read-only history list with optional \`severity\` and \`q\` search |
| \`GET\` | \`/api/audit\` | Server-side immutable read-only & blocked-write audit trail |
| \`POST\` | \`/api/audit/test-write-block\` | Live proof endpoint returning HTTP \`403 WRITE_BLOCKED\` |

## Local Setup & Verification
\`\`\`bash
npm install
cp .env.example .env   # Add your GEMINI_API_KEY
npm run dev            # Runs Express + Vite at http://localhost:3000
npx tsx --test src/engine/engine.test.ts
npm run lint && npm run build
\`\`\`

## Benchmark Summary (6 Scenarios, Seed 42)
- **Root-cause accuracy:** **6 / 6 (100%)**
- **False positives on healthy traffic:** **0**
- **Average prompt payload compression:** **~91%** vs raw telemetry rows
`;

export const PRESENTATION_OUTLINE_MARKDOWN = `# Nexora-AI — Presentation Deck Outline (Unstop Level 1)

**Submission Deadline:** 24 December 2026, 11:59 PM IST
**Deliverables:** GitHub Repository Link + Presentation Deck Link

---

## Slide 1 — Title & Hook
- **Title:** Nexora-AI: Read-Only Multi-Agent Root Cause Diagnosis
- **Subtitle:** Finding *what* went wrong, *where*, and *why* in under 5 seconds—with zero write risk and zero hallucinated evidence.
- **Team / Event:** Level 1: Detection and Root Cause Diagnosis

## Slide 2 — The Problem & Pain Points
- Modern cloud & data platforms trigger floods of **symptom alerts** (API slow, HTTP 5xx) instead of naming the **upstream root cause**.
- Manual triage wastes 30–60 minutes per incident across metrics, logs, and service maps.
- Naive AI chatbots risk **hallucinating timestamps**, burning tokens on healthy traffic, and threatening safety if granted write access.

## Slide 3 — Our Solution & Architecture
- Show the 3-stage **Math-First, LLM-Second** pipeline:
  1. **Observe & Detect:** Dual-layer Robust Z-Score (MAD) + Multivariate L2 Drift Score.
  2. **Investigate (Read-Only):** 3 specialized agents querying only whitelisted read tools.
  3. **Diagnose & Verify:** Causal topology scorer + Gemini structured JSON + Citation Gate.

## Slide 4 — Strict Read-Only Safety Firewall
- **Architectural guarantee, not just a prompt rule.**
- Client \`ReadOnlyGateway\` exposes zero mutating methods.
- Backend \`POST /api/audit/test-write-block\` returns **HTTP 403** and logs every blocked attempt in the immutable **Audit Log** tab.

## Slide 5 — High-Efficiency LLM Routing Strategy
- **Tier 0 (Math Gate):** Healthy traffic costs **0 tokens**.
- **Tier 1 (Default):** \`gemini-3.5-flash-lite\` for fast, reliable JSON synthesis (~1.3–5.7s).
- **Tier 2 (Escalation):** \`gemini-helium\` only for ambiguous multi-fault incidents, with automatic failover.
- **Fingerprint Cache + Compression:** **84%–97%** fewer tokens than dumping raw logs; repeat alerts hit cache at **0 tokens**.

## Slide 6 — Live Product Demo Script (2 Minutes)
1. **Default Incident (\`database_latency\`):** Show **What / Where / Why**, **97% confidence**, **5-stage Agent Trace**, and shaded anomaly windows.
2. **Causal Topology Tab:** Show \`postgres-db\` isolated as **Root cause** vs \`api-gateway\` as **Downstream symptom**.
3. **Evidence & Audit Log Tabs:** Highlight cited log IDs (\`E1\`, \`E2\`) and click **Test server HTTP 403 block**.
4. **Live Webhook / Stream:** Click **Send webhook test** (\`POST /api/ingest\`) or **Live stream -> Inject fault**.

## Slide 7 — Quantitative Evaluation & Proof
- Screenshot the **Evaluation** tab:
  - **6 / 6 scenarios passed (100%)**
  - **0 false positives** on normal baseline traffic
  - **~91% average token compression** vs naive raw telemetry prompts

## Slide 8 — Roadmap to Level 2 (Final Stage)
- Add read-only Prometheus/OpenTelemetry & PostgreSQL \`pg_stat_statements\` connectors.
- Add human-in-the-loop remediation PR/runbook approval workflows (with rollback dry-run simulation).
- Add persistent cloud incident analytics and Slack/PagerDuty read-only alert enrichment.
`;
