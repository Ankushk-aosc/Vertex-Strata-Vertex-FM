"""Render VERTEX_MASTER_SPECIFICATION.md as one self-contained HTML page (for sharing as an Artifact).

Handles the Markdown subset the document uses: headings, paragraphs, tables, bullet and numbered lists,
blockquotes, fenced code (```mermaid becomes <pre class="mermaid">), horizontal rules, **bold**, *italic*,
`code` and [links](url). Usage:

    python -I docs/17-master/tools/render_html.py <output.html>
"""
from __future__ import annotations

import html
import re
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "VERTEX_MASTER_SPECIFICATION.md"

STATUS = {
    "Confirmed": "ev-confirmed", "Observed": "ev-observed", "Inferred": "ev-inferred", "Proposed": "ev-proposed",
    "Unknown": "ev-unknown", "Conflict": "ev-conflict",
    "Complete": "st-done", "Implemented locally": "st-local", "In Progress": "st-progress", "Planned": "st-planned",
    "Future": "st-future", "Pending Decision": "st-pending", "Blocked": "st-blocked", "Done": "st-done",
}


def inline(text: str) -> str:
    codes: list[str] = []

    def keep(m: re.Match[str]) -> str:
        codes.append(m.group(1))
        return f"\x00{len(codes) - 1}\x00"

    text = re.sub(r"`([^`]+)`", keep, text)
    text = html.escape(text, quote=False)
    text = re.sub(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", r'<a href="\2" target="_blank" rel="noopener">\1</a>', text)

    def bold(m: re.Match[str]) -> str:
        inner = m.group(1)
        cls = STATUS.get(inner.strip())
        return f'<span class="chip {cls}">{inner}</span>' if cls else f"<strong>{inner}</strong>"

    text = text.replace("\\*", "\x01")  # escaped asterisk: keep literal
    text = re.sub(r"\*\*(.+?)\*\*", bold, text)
    text = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", text)
    text = text.replace("\x01", "*")
    text = re.sub(r"\x00(\d+)\x00", lambda m: f"<code>{html.escape(codes[int(m.group(1))], quote=False)}</code>", text)
    return text


def cells(line: str) -> list[str]:
    parts = re.split(r"(?<!\\)\|", line.strip().strip("|"))
    return [p.strip().replace("\\|", "|") for p in parts]


def slug(n: int, title: str) -> str:
    m = re.match(r"(\d+)\.", title)
    if m:
        return f"sec-{m.group(1)}"
    m = re.match(r"Appendix ([A-P])\b", title)
    if m:
        return f"app-{m.group(1).lower()}"
    return f"h-{n}"


def convert(md: str) -> tuple[str, list[tuple[int, str, str]]]:
    lines = md.splitlines()
    out: list[str] = []
    toc: list[tuple[int, str, str]] = []
    i = 0
    n = 0
    para: list[str] = []

    def flush() -> None:
        if para:
            out.append("<p>" + inline(" ".join(para)) + "</p>")
            para.clear()

    while i < len(lines):
        line = lines[i]
        if line.startswith("```"):
            flush()
            lang = line[3:].strip()
            body = []
            i += 1
            while i < len(lines) and not lines[i].startswith("```"):
                body.append(lines[i])
                i += 1
            code = html.escape("\n".join(body), quote=False)
            if lang == "mermaid":
                out.append(f'<div class="diagram"><pre class="mermaid">{code}</pre></div>')
            else:
                out.append(f'<div class="scroll"><pre class="code"><code>{code}</code></pre></div>')
            i += 1
            continue
        m = re.match(r"^(#{1,6}) (.*)$", line)
        if m:
            flush()
            level, title = len(m.group(1)), m.group(2).strip()
            n += 1
            anchor = slug(n, title)
            if level <= 2 and anchor != "h-1":
                toc.append((level, anchor, re.sub(r"[*`]", "", title)))
            out.append(f'<h{level} id="{anchor}">{inline(title)}</h{level}>')
            i += 1
            continue
        if line.startswith("|") and i + 1 < len(lines) and re.match(r"^\|[\s:|-]+\|$", lines[i + 1].strip()):
            flush()
            head = cells(line)
            i += 2
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append(cells(lines[i]))
                i += 1
            t = ['<div class="scroll"><table><thead><tr>' + "".join(f"<th>{inline(c)}</th>" for c in head) + "</tr></thead><tbody>"]
            t += ["<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in rows]
            t.append("</tbody></table></div>")
            out.append("".join(t))
            continue
        if line.startswith(">"):
            flush()
            quote = []
            while i < len(lines) and lines[i].startswith(">"):
                quote.append(lines[i].lstrip(">").strip())
                i += 1
            out.append('<blockquote><p>' + inline(" ".join(quote)) + "</p></blockquote>")
            continue
        if re.match(r"^\s*([-*]|\d+\.) ", line):
            flush()
            ordered = bool(re.match(r"^\s*\d+\. ", line))
            tag = "ol" if ordered else "ul"
            items: list[str] = []
            while i < len(lines) and (re.match(r"^\s*([-*]|\d+\.) ", lines[i]) or (lines[i].startswith("  ") and items)):
                cur = lines[i]
                if re.match(r"^\s*([-*]|\d+\.) ", cur):
                    items.append(re.sub(r"^\s*([-*]|\d+\.) ", "", cur))
                else:
                    items[-1] += " " + cur.strip()
                i += 1
            out.append(f"<{tag}>" + "".join(f"<li>{inline(x)}</li>" for x in items) + f"</{tag}>")
            continue
        if line.strip() == "---":
            flush()
            out.append("<hr>")
            i += 1
            continue
        if not line.strip():
            flush()
            i += 1
            continue
        para.append(line.strip())
        i += 1
    flush()
    return "\n".join(out), toc


CSS = """
/* Layout: fixed contents rail on wide screens, single reading column with wide tables scrolling in place. */
:root {
  --bg: #f6f8f9; --surface: #ffffff; --fg: #17222b; --muted: #55646f; --line: #d8e0e5;
  --accent: #0f6b74; --accent-soft: #e2f1f2; --code-bg: #eef2f4;
  --ok: #1d7a4a; --ok-soft: #e1f3e8; --warn: #9a5b00; --warn-soft: #fbefd9; --bad: #a3322b; --bad-soft: #f8e3e1;
  --info: #2b5aa6; --info-soft: #e4ecf8; --neutral-soft: #eceff2;
  --font-body: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif;
  --font-head: "IBM Plex Sans Condensed", "IBM Plex Sans", "Segoe UI", system-ui, sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {
  --bg: #0f161b; --surface: #151f26; --fg: #e3eaee; --muted: #9aaab4; --line: #2a3943;
  --accent: #5cc2c9; --accent-soft: #163236; --code-bg: #1b2830;
  --ok: #6fd39a; --ok-soft: #143323; --warn: #f0b35a; --warn-soft: #3a2a10; --bad: #f08a80; --bad-soft: #3c1a17;
  --info: #8db4f0; --info-soft: #18263d; --neutral-soft: #222e36; color-scheme: dark; } }
:root[data-theme="dark"] {
  --bg: #0f161b; --surface: #151f26; --fg: #e3eaee; --muted: #9aaab4; --line: #2a3943;
  --accent: #5cc2c9; --accent-soft: #163236; --code-bg: #1b2830;
  --ok: #6fd39a; --ok-soft: #143323; --warn: #f0b35a; --warn-soft: #3a2a10; --bad: #f08a80; --bad-soft: #3c1a17;
  --info: #8db4f0; --info-soft: #18263d; --neutral-soft: #222e36; color-scheme: dark; }
body { background: var(--bg); color: var(--fg); font: 15px/1.6 var(--font-body); }
.shell { display: grid; grid-template-columns: 17rem minmax(0, 1fr); gap: 2.5rem; max-width: 92rem; margin: 0 auto;
  padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); padding-block: 2rem 4rem; }
nav.toc { position: sticky; top: calc(env(safe-area-inset-top, 0px) + 1rem); align-self: start; max-height: calc(100vh - 2rem);
  overflow-y: auto; font-size: 13px; line-height: 1.45; padding-right: .5rem; border-right: 1px solid var(--line); }
nav.toc .brand { font: 600 14px/1.3 var(--font-head); color: var(--accent); letter-spacing: .02em; margin-bottom: .75rem; cursor: pointer; }
@media (min-width: 901px) { nav.toc summary { list-style: none; pointer-events: none; } nav.toc summary::-webkit-details-marker { display: none; } }
nav.toc a { display: block; color: var(--muted); text-decoration: none; padding: .2rem .5rem; border-radius: 4px; }
nav.toc a:hover, nav.toc a:focus-visible { color: var(--fg); background: var(--accent-soft); outline: none; }
nav.toc .group { margin-top: .9rem; font: 600 11px/1 var(--font-body); text-transform: uppercase; letter-spacing: .08em; color: var(--muted); padding-left: .5rem; }
main { min-width: 0; max-width: 64rem; }
h1 { font: 600 2.4rem/1.15 var(--font-head); margin: 0 0 .25rem; text-wrap: balance; }
h1 + h2 { font: 400 1.35rem/1.3 var(--font-body); color: var(--muted); margin: 0 0 1.5rem; border: 0; padding: 0; }
h2 { font: 600 1.55rem/1.25 var(--font-head); margin: 3rem 0 1rem; padding-top: 1rem; border-top: 2px solid var(--accent); text-wrap: balance; scroll-margin-top: 1rem; }
h3 { font: 600 1.15rem/1.3 var(--font-head); margin: 2rem 0 .6rem; scroll-margin-top: 1rem; }
h4, h5 { font: 600 1rem/1.3 var(--font-body); margin: 1.5rem 0 .5rem; }
p, li { max-width: 70ch; }
a { color: var(--accent); }
hr { border: 0; border-top: 1px solid var(--line); margin: 2.5rem 0; }
blockquote { margin: 1.25rem 0; padding: .75rem 1rem; background: var(--accent-soft); border-left: 3px solid var(--accent); border-radius: 0 6px 6px 0; }
blockquote p { margin: 0; }
code { font: 0.86em/1.4 var(--font-mono); background: var(--code-bg); padding: .08em .35em; border-radius: 3px; overflow-wrap: anywhere; }
pre.code { margin: 0; padding: 1rem; background: var(--code-bg); border-radius: 6px; font: 12.5px/1.5 var(--font-mono); }
pre.code code { background: none; padding: 0; }
.scroll { overflow-x: auto; margin: 1rem 0 1.25rem; }
table { border-collapse: collapse; width: 100%; font-size: 13.5px; background: var(--surface); font-variant-numeric: tabular-nums; }
th, td { text-align: left; vertical-align: top; padding: .45rem .6rem; border-bottom: 1px solid var(--line); }
th { font-weight: 600; background: var(--neutral-soft); white-space: nowrap; }
td { min-width: 6rem; }
td:first-child { white-space: nowrap; }
.diagram { overflow-x: auto; margin: 1.25rem 0; padding: 1rem; background: var(--surface); border: 1px solid var(--line); border-radius: 8px; }
pre.mermaid { margin: 0; font: 12px/1.4 var(--font-mono); white-space: pre; color: var(--muted); }
.chip { display: inline-block; font: 600 .78em/1.5 var(--font-body); padding: 0 .45em; border-radius: 999px; white-space: nowrap; background: var(--neutral-soft); color: var(--fg); }
.ev-confirmed, .st-done { background: var(--ok-soft); color: var(--ok); }
.ev-observed { background: var(--info-soft); color: var(--info); }
.ev-inferred, .st-planned { background: var(--neutral-soft); color: var(--muted); }
.ev-proposed, .st-local, .st-progress { background: var(--accent-soft); color: var(--accent); }
.ev-unknown, .st-pending, .st-future { background: var(--warn-soft); color: var(--warn); }
.ev-conflict, .st-blocked { background: var(--bad-soft); color: var(--bad); }
.cover { padding: 2rem; margin-bottom: 2rem; background: var(--surface); border: 1px solid var(--line); border-radius: 10px; }
.cover .eyebrow { font: 600 12px/1 var(--font-body); letter-spacing: .1em; text-transform: uppercase; color: var(--accent); margin-bottom: 1rem; }
@media (max-width: 900px) {
  .shell { grid-template-columns: minmax(0, 1fr); gap: 1rem; }
  nav.toc { position: static; max-height: none; border-right: 0; border-bottom: 1px solid var(--line); padding-bottom: 1rem; }
  nav.toc .links { columns: 2; column-gap: 1rem; }
  h1 { font-size: 1.9rem; }
}
@media (prefers-reduced-motion: reduce) { * { scroll-behavior: auto !important; } }
"""


def main() -> None:
    out_path = Path(sys.argv[1])
    md = SRC.read_text(encoding="utf-8")
    body, toc = convert(md)
    # Wrap the cover (everything before "Document control") in a cover card.
    split = body.find('<h2 id="h-')
    cover_end = body.find("<hr>")
    if cover_end > 0:
        body = '<section class="cover"><div class="eyebrow">Master document · v1.0 · Draft for client review</div>' + body[:cover_end] + "</section>" + body[cover_end + 4:]
    groups = {"sec-1": "Product", "sec-4": "Architecture", "sec-8": "Products in detail", "sec-13": "Engineering",
              "sec-22": "Delivery", "sec-31": "Assurance", "app-a": "Appendices"}
    links = []
    for level, anchor, title in toc:
        if anchor.startswith("h-") and title not in ("Document control",):
            continue
        if anchor in groups:
            links.append(f'<div class="group">{groups[anchor]}</div>')
        label = re.sub(r"^(\d+)\. ", r"\1 · ", title)
        label = label.replace("Appendix ", "")
        links.append(f'<a href="#{anchor}">{html.escape(label)}</a>')
    page = f"""<title>Vertex Master Specification</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600&family=IBM+Plex+Sans+Condensed:wght@600&family=IBM+Plex+Sans:wght@400;600&display=swap">
<style>{CSS}</style>
<div class="shell">
<nav class="toc" aria-label="Contents"><details id="toc-details" open><summary class="brand">Vertex Strata + Vertex FM · Contents</summary><div class="links">{''.join(links)}</div></details></nav>
<main>
{body}
</main>
</div>
<script>
// Contents stay open beside the text on wide screens; on phones they start collapsed above it.
(function () {{
  var d = document.getElementById("toc-details");
  var wide = window.matchMedia("(min-width: 901px)");
  function sync() {{ d.open = wide.matches; }}
  sync();
  if (wide.addEventListener) wide.addEventListener("change", sync);
  d.querySelectorAll("a").forEach(function (a) {{ a.addEventListener("click", function () {{ if (!wide.matches) d.open = false; }}); }});
}})();
</script>
"""
    out_path.write_text(page, encoding="utf-8", newline="\n")
    print(f"wrote {out_path} ({len(page) // 1024} KB, {body.count('class=\"mermaid\"')} diagrams)")


if __name__ == "__main__":
    main()
