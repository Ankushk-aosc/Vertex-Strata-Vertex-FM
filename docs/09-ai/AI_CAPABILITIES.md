# AI Capabilities (POC)

| ID | Capability | Users | Mode | Example | Evidence analogue |
|---|---|---|---|---|---|
| AIC-01 | Strata Q&A | s_mgr, s_acct | read tools | "Which lots in Harbour View are at arrears level 2 and how much do they owe?" | EV-110, EV-113 |
| AIC-02 | FM Q&A | fm_mgr, fm_coord | read tools | "Which P1/P2 work orders will breach SLA in the next 4 hours?" | EV-079 |
| AIC-03 | Document Q&A (RAG) | staff | rag | "What does by-law 12 say about pets? Cite it." | EV-114 |
| AIC-04 | Summaries | staff | read tools | "Summarise this scheme's position before the AGM" (financials, arrears, open works, insurance expiry) | EV-110 |
| AIC-05 | Email reply drafting | s_mgr | draft | Owner asks balance → draft with ledger figures | EV-113 |
| AIC-06 | Invoice extraction | s_acct | extraction | PDF → supplier, ABN, invoice no., dates, totals, GST, line items, suggested account | EV-111 |
| AIC-07 | Quote comparison summary | s_mgr | read tools | Compare 3 quotes for roof repair | EV-053, EV-113 |
| AIC-08 | Action proposals | staff | propose→confirm | "Create a follow-up task for lot 7 next Monday" → task proposal card | PROPOSED |
| AIC-09 | Request triage suggestion | fm_coord | classification | Suggest category, priority and asset for a new request (coordinator confirms) | EV-085 |
| FX-11 | Owner email reply drafts | strata_manager, strata_accountant | draft + human review | Match sender email, prepare a reply from that owner's active lots and outstanding charges, then review/edit/discard | EV-113, AIT-14, AIT-15 |

Out of POC scope: autonomous agents, outbound comms, AI onboarding/migration (EV-112, backlog BL-11), predictive failure ML (backlog BL-12).
