# 17 · Master specification

[VERTEX_MASTER_SPECIFICATION.md](VERTEX_MASTER_SPECIFICATION.md) is the consolidated client-ready document: product, solution architecture and engineering in one place. It was reconciled against the 121 source documents in `docs/00`–`docs/15`, the Plane package in `docs/16-plane` and the implementation state on 23 Nov 2026. Version 1.0 is a draft for client review.

| Path | What |
|---|---|
| `src/*.md` | Hand-written main text (sections 1–38). Edit these files |
| `tools/build_master.py` | Joins `src/` and generates appendices A–P from the source documents and `backlog.json` |
| `tools/render_html.py` | Renders the Markdown as one HTML page for sharing. Mermaid blocks become `<pre class="mermaid">` |
| `VERTEX_MASTER_SPECIFICATION.md` | Generated output. Do not edit by hand |

Regenerate after changing `src/` or any source document:

```powershell
python -I docs/17-master/tools/build_master.py
```

The source documents remain the detailed reference. Section 37 lists the contradictions found while consolidating, and Appendix P lists the open questions.
