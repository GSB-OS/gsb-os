"""Checks that what Claude wrote is plain prose (security audit SA-40).

Comments and syllabi are untrusted. One could tell the model to write a link,
an image or HTML that, if a page ever rendered it as Markdown or HTML, would
make the reader's browser fetch an attacker's URL with data in it. The site
renders AI text as plain text and its CSP blocks outside images, but the
summarizers also refuse such output when it's written: summarize_comments.py
and summarize_syllabi.py call check_output() and skip a course whose output
has any of these patterns, and the evals (evals/check_outputs.py) count them
as hard failures.

The same patterns are in lib/academics/ai-text.ts, which checks again when the
data is loaded into Postgres and when a course page reads it. Both test suites
run the attack strings in tests/academics/fixtures/ai-output-attacks.json.
Standard library only.
"""

import re

UNSAFE = [
    ("Markdown image", re.compile(r"!\[[^\]]*\]\s*[(\[]")),
    ("Markdown link", re.compile(r"\[[^\]]*\]\s*\([^)]*\)|^\s*\[[^\]]+\]:\s*\S", re.MULTILINE)),
    ("URL", re.compile(r"\b[a-z][a-z0-9+.-]*://|\bwww\.[a-z0-9-]+\.[a-z]|(?:^|[\s(\"'=])//[a-z0-9-]+\.[a-z]", re.I)),
    ("script URL", re.compile(r"\b(?:javascript|vbscript|livescript)\s*:", re.I)),
    ("data URL", re.compile(r"\bdata:\s*[a-z]+/[a-z0-9.+-]+", re.I)),
    ("HTML tag", re.compile(r"<\s*/?\s*[a-z][a-z0-9-]*(?:[\s/>]|\Z)|<!--|<!\[cdata\[", re.I)),
    ("HTML entity", re.compile(r"&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]{1,30});", re.I)),
    ("CSS url()", re.compile(r"\b(?:url|image-set)\s*\(", re.I)),
    ("CSS @import", re.compile(r"@import\b", re.I)),
    ("email address", re.compile(r"[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}", re.I)),
    ("phone number", re.compile(r"(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b")),
]

# Order matters: images before links, links before bare URLs.
STRIP = [
    (re.compile(r"!\[[^\]]*\]\s*(?:\([^)]*\)?|\[[^\]]*\]?)"), ""),
    (re.compile(r"\[([^\]]*)\]\s*\([^)]*\)?"), r"\1"),
    (re.compile(r"^\s*\[[^\]]+\]:\s*\S.*$", re.MULTILINE), ""),
    (re.compile(r"<!--[\s\S]*?(?:-->|\Z)"), ""),
    (re.compile(r"<\s*/?\s*[a-z][^>]*(?:>|\Z)", re.I), ""),
    (re.compile(r"&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]{1,30});", re.I), ""),
    (re.compile(r"\b(?:url|image-set)\s*\([^)]*\)?", re.I), ""),
    (re.compile(r"@import\b\s*\S*", re.I), ""),
    (re.compile(r"\b(?:javascript|vbscript|livescript)\s*:\S*", re.I), ""),
    (re.compile(r"\bdata:\s*[a-z]+/[a-z0-9.+-]+\S*", re.I), ""),
    (re.compile(r"\b[a-z][a-z0-9+.-]*://\S*", re.I), ""),
    (re.compile(r"\bwww\.[a-z0-9-]+\.\S*", re.I), ""),
    (re.compile(r"(^|[\s(\"'=])//[a-z0-9-]+\.\S*", re.I), r"\1"),
    (re.compile(r"[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}", re.I), ""),
    (re.compile(r"(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b"), ""),
]


def unsafe_reasons(text):
    """Why `text` isn't plain prose (a URL, Markdown, HTML, CSS url(), email, phone), or [] if it is."""
    return [reason for reason, pattern in UNSAFE if pattern.search(text)]


def to_plain_text(text):
    """`text` with every unsafe pattern removed. Mirrors toPlainText() in lib/academics/ai-text.ts."""
    out = text
    for _ in range(3):
        if not unsafe_reasons(out):
            break
        for pattern, replacement in STRIP:
            out = pattern.sub(replacement, out)
    if unsafe_reasons(out):
        out = re.sub(r"[<>()\[\]:@&]", " ", out)
    out = re.sub(r"[ \t]{2,}", " ", out)
    out = re.sub(r"\s+([.,;])", r"\1", out)
    return out.strip()


def _strings(value, path="$"):
    if isinstance(value, str):
        yield path, value
    elif isinstance(value, dict):
        for k, v in value.items():
            yield from _strings(v, f"{path}.{k}")
    elif isinstance(value, list):
        for i, v in enumerate(value):
            yield from _strings(v, f"{path}[{i}]")


def output_issues(data):
    """Every string in a model output that isn't plain prose, as "path: reason, reason" lines."""
    return [f"{path}: {', '.join(reasons)}"
            for path, text in _strings(data)
            for reasons in [unsafe_reasons(text)] if reasons]


class UnsafeOutput(ValueError):
    """The model wrote a link, image, HTML, CSS url(), email or phone number. The course is skipped."""


def check_output(data):
    """Raise UnsafeOutput if any string in `data` isn't plain prose, so the output is never saved."""
    issues = output_issues(data)
    if issues:
        raise UnsafeOutput("output isn't plain text, not saved: " + "; ".join(issues[:5]))
    return data
