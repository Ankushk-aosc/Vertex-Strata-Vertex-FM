"""Build docs/17-master/VERTEX_MASTER_SPECIFICATION.md.

The main text is hand-written in docs/17-master/src/*.md. Appendices A-P are generated here from the
source documents (docs/00-15) and the Plane package (docs/16-plane), so inventories never drift from
their sources. Run from the repository root:

    python -I docs/17-master/tools/build_master.py
"""
from __future__ import annotations

import json
import re
from pathlib import Path

DOCS = Path(__file__).resolve().parents[2]
MASTER = DOCS / "17-master"
OUT = MASTER / "VERTEX_MASTER_SPECIFICATION.md"

# Live Plane states read on 23 Nov 2026 (everything else is as recorded in backlog.json).
LIVE_IN_PROGRESS = {"VX-001": "4eeac95", "VX-002": "380ad18", "VX-003": "20125bf"}


def read(rel: str) -> str:
    return (DOCS / rel).read_text(encoding="utf-8")


def between(text: str, start: str, end: str | None = None) -> str:
    i = text.index(start)
    j = text.index(end, i + len(start)) if end else len(text)
    return text[i:j].strip()


def table_rows(text: str, prefix: str) -> list[list[str]]:
    rows = []
    for line in text.splitlines():
        if line.startswith("| " + prefix) or line.startswith("|" + prefix):
            cells = re.split(r"(?<!\\)\|", line.strip().strip("|"))
            rows.append([c.strip().replace("\\|", "|") for c in cells])
    return rows


def esc(s: str) -> str:
    return s.replace("|", "\\|").replace("\n", " ")


def md_table(header: list[str], rows: list[list[str]]) -> str:
    out = ["| " + " | ".join(header) + " |", "|" + "---|" * len(header)]
    out += ["| " + " | ".join(esc(str(c)) for c in r) + " |" for r in rows]
    return "\n".join(out)


def demote(md: str, levels: int = 2) -> str:
    """Push headings down so copied sections nest under an appendix heading."""
    return re.sub(r"^(#+) ", lambda m: "#" * min(6, len(m.group(1)) + levels) + " ", md, flags=re.M)


backlog = json.loads(read("16-plane/backlog.json"))
plane_ids = json.loads(read("16-plane/plane_ids.json"))
items = backlog["items"]
by_id = {i["id"]: i for i in items}
epics = {e["id"]: e for e in backlog["epics"]}
CYCLE = {"D1": "Day 1", "D2": "Day 2", "D3": "Day 3", "D4": "Day 4", "D5": "Day 5"}


def cycle_of(i: dict) -> str:
    c = i.get("cycle") or ""
    return CYCLE.get(c[:2], c) if c else "—"


def state_of(i: dict) -> str:
    if i["id"] in LIVE_IN_PROGRESS:
        return f"In Progress (implemented locally, `{LIVE_IN_PROGRESS[i['id']]}`)"
    return i.get("state") or "—"


def seq(i: dict) -> str:
    p = plane_ids.get(i["id"])
    return f"#{p['sequence_id']}" if isinstance(p, dict) and "sequence_id" in p else "—"


def items_tracing(kind: str, ident: str) -> list[dict]:
    return [i for i in items if ident in (i.get("trace") or {}).get(kind, [])]


def scope_of(found: list[dict]) -> str:
    if not found:
        return "—"
    if any(i["id"].startswith("VX") and i.get("cycle") for i in found):
        return "Demo Lite"
    if any(i["id"].startswith("FX") for i in found):
        return "Future"
    return "Stretch"


def ids(found: list[dict]) -> str:
    return ", ".join(i["id"] for i in found) or "—"


parts: list[str] = []

# ---------------------------------------------------------------- Appendix A
fr_text = read("02-requirements/FUNCTIONAL_REQUIREMENTS.md")
fr_rows = table_rows(fr_text, "FR-")
rows = []
for r in fr_rows:
    found = items_tracing("req", r[0])
    rows.append([r[0], r[1], r[3], r[4], ids(found), scope_of(found)])
parts.append(
    "## Appendix A — Requirements matrix\n\n"
    "Every functional requirement, its feature, priority (M must · S should · C could), evidence source, the Plane items that "
    "implement it, and whether it is in the 5-day build (Demo Lite), post-Day-5 (Future) or an unscheduled stretch item. "
    "Generated from `02-requirements/FUNCTIONAL_REQUIREMENTS.md` and `16-plane/backlog.json`.\n\n"
    + md_table(["Requirement", "Feature", "Priority", "Source", "Plane items", "Scope"], rows)
)

# ---------------------------------------------------------------- Appendix B
nfr = read("02-requirements/NON_FUNCTIONAL_REQUIREMENTS.md")
parts.append(
    "## Appendix B — Functional and non-functional requirements\n\n"
    "Verbatim from `02-requirements/FUNCTIONAL_REQUIREMENTS.md` (75 FRs) and `NON_FUNCTIONAL_REQUIREMENTS.md` (20 NFRs). "
    "49 user stories with acceptance criteria are in `02-requirements/USER_STORIES.md`.\n\n"
    + demote(between(fr_text, "## Shared (F-SH)"))
    + "\n\n### Non-functional requirements (POC targets — all Proposed)\n\n"
    + between(nfr, "| ID |")
)

# ---------------------------------------------------------------- Appendix C
br = read("02-requirements/BUSINESS_RULES.md")
parts.append(
    "## Appendix C — Business rules\n\n"
    "Verbatim from `02-requirements/BUSINESS_RULES.md`. All thresholds are configurable defaults (Proposed) unless an "
    "evidence ID is cited; ⚖ marks jurisdiction-sensitive rules that need SME validation before production.\n\n"
    + demote(between(br, "## Shared"))
)

# ---------------------------------------------------------------- Appendix D
wf_text = read("01-product/WORKFLOW_CATALOG.md")
wf_rows = table_rows(wf_text, "WF-")
seen = set()
rows = []
for r in wf_rows:
    if r[0] in seen or len(r) < 4:
        continue
    seen.add(r[0])
    found = items_tracing("wf", r[0])
    rows.append([r[0], r[1], r[2], r[3], ids(found), scope_of(found)])
parts.append(
    "## Appendix D — Workflow inventory\n\n"
    "27 workflows from `01-product/WORKFLOW_CATALOG.md`, where each one is specified step by step (trigger, actor, "
    "authentication, authorization, input, validation, rules, calculation, database changes, integration, notification, "
    "audit, reporting, final state) with [E]/[I]/[P]/[U] labels.\n\n"
    + md_table(["ID", "Workflow", "Product", "Features", "Plane items", "Scope"], rows)
)

# ---------------------------------------------------------------- Appendix E
scr_text = read("08-ux/SCREEN_INVENTORY.md")
rows = []
for r in table_rows(scr_text, "SCR-"):
    sid, _, name = r[0].partition(" ")
    found = items_tracing("scr", sid)
    # Columns: Screen, Purpose, Actor, Navigation, Data, Actions, Filters, Forms, Validation, Permissions, API, States, ...
    rows.append([sid, name, r[1], r[2], r[9] if len(r) > 9 else "", r[10] if len(r) > 10 else "",
                 r[13] if len(r) > 13 else "", ids(found), scope_of(found)])
parts.append(
    "## Appendix E — Screen inventory\n\n"
    "All 63 screens from `08-ux/SCREEN_INVENTORY.md` (which also specifies data, actions, filters, forms, validation, UX "
    "states, notifications and unknowns for each). Only W15 and W16 are Observed; all other layouts are Proposed.\n\n"
    + md_table(["Screen", "Name", "Purpose", "Actor", "Permission", "API", "Evidence", "Plane items", "Scope"], rows)
)

# ---------------------------------------------------------------- Appendix F
api = read("07-api/API_CATALOG.md")
parts.append(
    "## Appendix F — API inventory\n\n"
    "Verbatim from `07-api/API_CATALOG.md`. **Every path is a Proposed Vertex API; none is an Urbanise endpoint** "
    "(Urbanise's actual API is Unknown, EV-008). The evidence column refers to the business capability. 🔑 = requires "
    "`Idempotency-Key`. Formal OpenAPI 3.1 exists for 45 core operations (`07-api/OPENAPI.yaml`); the rest are "
    "catalogued only. No domain endpoint is implemented yet; the API core and probes are implemented locally (VX-003).\n\n"
    + demote(between(api, "## Platform", "**Total"))
    + "\n\n**Total: about 190 operations across about 150 paths.**"
)

# ---------------------------------------------------------------- Appendix G
schema = read("06-database/SCHEMA.sql")
def create_tables(sql: str) -> list[tuple[str, str, str]]:
    """Every CREATE TABLE with its column body, matching parentheses (some tables are on one line)."""
    found = []
    for m in re.finditer(r"CREATE TABLE (\w+)\.(\w+) \(", sql):
        depth, k = 1, m.end()
        while depth and k < len(sql):
            depth += {"(": 1, ")": -1}.get(sql[k], 0)
            k += 1
        found.append((m.group(1), m.group(2), sql[m.end():k - 1]))
    return found


blocks = create_tables(schema)
by_schema: dict[str, list[list[str]]] = {}
for sch, tbl, body in blocks:
    has_tenant = re.search(r"\btenant_id\b", body) is not None
    nullable = has_tenant and re.search(r"\btenant_id uuid NOT NULL", body) is None
    rls = "Yes" if has_tenant else "No (not tenant-scoped)"
    if nullable:
        rls = "Yes (tenant_id nullable: NULL rows invisible to app_user)"
    by_schema.setdefault(sch, []).append([f"{sch}.{tbl}", rls])
lines = [
    "## Appendix G — Database entity inventory\n",
    f"All {len(blocks)} tables in `06-database/SCHEMA.sql`, applied unchanged by migration "
    "`apps/api/migrations/0001_baseline.sql` (VX-002, implemented locally). \"RLS\" shows whether the table gets the "
    "`tenant_isolation` policy (every table with a `tenant_id` column does; the migration fails otherwise). Entity meanings "
    "are in `06-database/DOMAIN_MODEL.md`.\n",
]
for sch in ("platform", "common", "strata", "fm", "ai"):
    rows_s = by_schema.get(sch, [])
    lines.append(f"### Schema `{sch}` ({len(rows_s)} tables)\n")
    lines.append(md_table(["Table", "RLS"], rows_s) + "\n")
parts.append("\n".join(lines))

# ---------------------------------------------------------------- Appendix H
ev = read("00-discovery/EVIDENCE_REGISTER.md")
rows = []
for r in table_rows(ev, "EV-"):
    # ID | Source IDs | Page | Product | Area | Claim | Type | Class | Confidence | Features | ...
    if len(r) >= 9:
        rows.append([r[0], r[1], r[3], r[4], r[5], r[7], r[8], r[9] if len(r) > 9 else ""])
web = read("00-discovery/WEB_SOURCE_REGISTER.md")
src_rows = [[r[0], r[1], r[2]] for r in table_rows(web, "W") if re.match(r"W\d\d", r[0])]
parts.append(
    "## Appendix H — Evidence register\n\n"
    "Summary of `00-discovery/EVIDENCE_REGISTER.md` (96 rows). Claims are short paraphrases recorded by the research, not "
    "quotations. The full register also maps each row to workflows, entities, APIs, screens and POC design notes.\n\n"
    "### Sources\n\n" + md_table(["ID", "URL / document", "Title"], src_rows)
    + "\n\n### Evidence rows\n\n"
    + md_table(["ID", "Sources", "Product", "Area", "Claim (paraphrase)", "Class", "Confidence", "Features"], rows)
)

# ---------------------------------------------------------------- Appendix I
tm = read("14-traceability/TRACEABILITY_MATRIX.md")
gaps = read("14-traceability/TRACEABILITY_GAPS.md")
parts.append(
    "## Appendix I — Traceability matrix\n\n"
    "Verbatim from `14-traceability/TRACEABILITY_MATRIX.md` (53 features). The Plane item for each feature is in "
    "Appendix A (by requirement) and in §31.\n\n"
    + between(tm, "| Feature |")
    + "\n\n### Accepted traceability gaps\n\n"
    + between(gaps, "| # | Feature | Missing link |")
)

# ---------------------------------------------------------------- Appendix J
rows = []
for i in items:
    if i["id"].startswith("D-"):
        rows.append([i["id"], seq(i), i["title"].replace("Decision Required: ", ""), i["priority"], cycle_of(i),
                     ", ".join(i.get("labels", [])), i.get("state", "")])
parts.append(
    "## Appendix J — Decision register\n\n"
    "The 16 decision items in Plane (label `BLOCKED / UNKNOWN`). Owners, needed-by dates, blocking status and fallbacks "
    "are in §26. A decision is recorded only when its owner makes it; none is converted into a confirmed requirement.\n\n"
    + md_table(["ID", "Plane #", "Decision", "Priority", "Target cycle", "Labels", "State"], rows)
)

# ---------------------------------------------------------------- Appendix K
risks = read("16-plane/pages/04_RISKS_AND_UNKNOWNS.md")
parts.append(
    "## Appendix K — Risk register\n\n"
    "Verbatim from Plane page 04. Working impact and probability grades, plus two risks found during implementation "
    "(R-21, R-22), are in §27.\n\n"
    + between(risks, "| # | Risk |", "**Scope-cut order")
)

# ---------------------------------------------------------------- Appendix L
rows = []
for i in items:
    rows.append([i["id"], seq(i), i["title"], i.get("epic", ""), i.get("lane", ""), cycle_of(i), i.get("priority", ""),
                 i.get("est_h", ""), ", ".join(i.get("depends_on", [])) or "—", i.get("evidence", ""), state_of(i)])
ep_rows = [[e["id"], plane_ids.get(e["id"], {}).get("sequence_id", "—") if isinstance(plane_ids.get(e["id"]), dict) else "—",
            e["title"].replace("EPIC: ", ""), e.get("module") or "—", e.get("evidence", "")] for e in backlog["epics"]]
parts.append(
    "## Appendix L — Plane backlog mapping\n\n"
    "All 24 epics and 87 work items from `16-plane/backlog.json`, with Plane sequence numbers from `plane_ids.json`. "
    "States: VX-001..003 are In Progress in Plane (read 23 Nov 2026); every other item is as recorded (Todo for Day 1, "
    "Backlog otherwise). No project item is Done.\n\n"
    "### Epics\n\n" + md_table(["Epic", "Plane #", "Title", "Module", "Evidence"], ep_rows)
    + "\n\n### Work items\n\n"
    + md_table(["ID", "Plane #", "Title", "Epic", "Lane", "Cycle", "Priority", "Est. h", "Depends on", "Evidence", "State"], rows)
)

# ---------------------------------------------------------------- Appendix M
rows = []
for lane in ("DEV1", "DEV2", "DEV3", "DEV4"):
    for c in ("D1", "D2", "D3", "D4", "D5"):
        its = [i for i in items if i.get("lane") == lane and (i.get("cycle") or "").startswith(c)]
        if its:
            rows.append([lane, CYCLE[c], "; ".join(f"{i['id']} ({i['est_h']} h)" for i in its),
                         f"{sum(float(i['est_h']) for i in its):g}"])
    later = [i for i in items if i.get("lane") == lane and not i.get("cycle")]
    if later:
        rows.append([lane, "Unscheduled / post-Day-5", "; ".join(f"{i['id']} ({i['est_h']} h)" for i in later),
                     f"{sum(float(i['est_h']) for i in later):g}"])
parts.append(
    "## Appendix M — Developer allocation\n\n"
    "Hours per lane per day, computed from `backlog.json` (capacity 6.5 productive h/dev/day).\n\n"
    + md_table(["Lane", "Day", "Items", "Hours"], rows)
)

# ---------------------------------------------------------------- Appendix N
lines = ["## Appendix N — Acceptance criteria\n",
         "Acceptance criteria of every Day 1–5 work item, from `backlog.json`. Test IDs refer to `12-testing/` and "
         "`09-ai/AI_TEST_CASES.md`. An item is Done only when these pass in CI on a merged pull request, or are "
         "recorded in Day 5 validation.\n"]
for i in items:
    if i["id"].startswith("VX"):
        lines.append(f"### {i['id']} — {i['title']}\n")
        lines.append(f"*{i.get('lane', '')} · {cycle_of(i)} · {i.get('priority', '')} · {i.get('est_h', '')} h · "
                     f"state: {state_of(i)}*\n")
        lines += [f"- {a}" for a in i.get("acceptance", [])]
        lines.append("")
parts.append("\n".join(lines))

# ---------------------------------------------------------------- Appendix O
fb = read("15-build/FUTURE_BACKLOG.md")
kl = read("15-build/KNOWN_LIMITATIONS.md")
rows = [[i["id"], seq(i), i["title"], i.get("lane", ""), i.get("est_h", ""), ", ".join(i.get("depends_on", [])) or "—"]
        for i in items if i["id"].startswith("FX")]
parts.append(
    "## Appendix O — Future scope\n\n"
    "### Post-Day-5 Plane items\n\n" + md_table(["ID", "Plane #", "Item", "Lane", "Est. h", "Depends on"], rows)
    + "\n\n### Future backlog (BL-01..BL-20, umbrella FX-21)\n\n" + between(fb, "| ID |")
    + "\n\n### Known limitations of the POC\n\n" + between(kl, "1. ")
)

# ---------------------------------------------------------------- Appendix P
unk = read("00-discovery/UNKNOWN_INFORMATION.md")
conf = read("00-discovery/CONFLICTING_INFORMATION.md")
gap = read("00-discovery/RESEARCH_GAPS.md")
open_conf = [r for r in table_rows(conf, "C-") if "UNKNOWN" in r[5]]
parts.append(
    "## Appendix P — Open questions\n\n"
    "### Questions raised while consolidating this document (confirmation required)\n\n"
    "| # | Question | Raised in |\n|---|---|---|\n"
    "| Q-01 | WF-22 says condition 5 reduces remaining life by 50%; BR-FM-12 and ASSET_LIFECYCLE say 60% (factor 0.4). Which is intended? | §37 #8 |\n"
    "| Q-02 | Which error codes should a missing `Idempotency-Key` or `If-Match` return? (Implemented as 400 `MALFORMED_REQUEST`.) | §37 #12 |\n"
    "| Q-03 | Is FM contract management (\"Contracts\") in scope? It is not defined in the documents. | §37 #13 |\n"
    "| Q-04 | What are the commercial outcomes and success measures beyond the Day 5 gate? | §2.4 |\n"
    "| Q-05 | Should developer ownership follow the Plane lanes, or the alternative split in the document brief? | §22 |\n"
    "| Q-06 | How should system (NULL-tenant) outbox and audit rows, and global notification templates, be handled under strict RLS? | §14.4 |\n"
    "| Q-07 | When will the GitHub remote be created so CI, pull requests and branch protection can run? | R-21 |\n"
    "| Q-08 | Which item builds the audit-log screen (SCR-004) and `/audit-events` API that demo step 23 needs? | §37 #17 |\n"
    "\n### Open conflicts (evidence unchanged)\n\n"
    + md_table(["ID", "Topic", "Status", "POC handling"], [[r[0], r[1], r[5], r[6]] for r in open_conf])
    + "\n\n### Unknowns\n\n" + demote(between(unk, "## Internal implementation"))
    + "\n\n### Research gaps\n\n" + between(gap, "| ID |")
)

body = "\n\n".join((MASTER / "src" / f).read_text(encoding="utf-8").strip() for f in sorted(p.name for p in (MASTER / "src").glob("*.md")))
appendix = "\n\n---\n\n# Appendices\n\n" + "\n\n---\n\n".join(parts)
OUT.write_text(body + appendix + "\n", encoding="utf-8", newline="\n")
print(f"wrote {OUT.relative_to(DOCS.parent)} ({len((body + appendix).split())} words)")
