# Document RAG — Document Types & Access

| Document kind | Product | Typical questions | Default visibility | Indexed |
|---|---|---|---|---|
| By-laws | Strata | pets, parking, renovations, noise | owners | ✔ |
| AGM/EGM minutes & agendas | Strata | "When was the painting levy approved?" | owners | ✔ |
| Committee minutes | Strata | committee decisions | committee | ✔ |
| Insurance policies/certificates | Strata | sum insured, excess, expiry | owners | ✔ |
| Financial reports (generated) | Strata | balances at date | committee | ✔ (structured preferred via tools) |
| Supplier contracts | Both | term, rates | staff | ✔ |
| Building plans / O&M manuals | FM | maintenance procedures | staff | ✔ |
| Compliance certificates | FM/Common | expiry, cover | staff | metadata only |
| Photos | FM | — | — | ✘ |
| Invoices | Strata | — | staff | ✘ (extraction pipeline instead) |

Staff conversations use the staff assistant permissions. The Strata owner portal at `/portal` and `/portal/{schemeId}` uses document authorization (BR-SH-03) with the caller’s owner grants. It searches clean, owner-visible by-law PDFs and returns up to three verbatim excerpts with document and page citations. The owner path uses local lexical search. Existing clean by-law PDFs are queued for indexing by migration 0012.

Citation UX: chip `[By-laws 2024 · p.7]` → opens document viewer at page with chunk highlighted.

Deletion/retention: chunk rows removed within 10 min of document deletion (event-driven) — test DOC-07.
