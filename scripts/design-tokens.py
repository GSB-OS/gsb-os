#!/usr/bin/env python3
"""Builds design-system/tokens.css from design-system/tokens.json and checks
WCAG contrast for every text and non-text pair the README promises.

    python3 scripts/design-tokens.py          # regenerate tokens.css + check
    python3 scripts/design-tokens.py --check  # check only, exit 1 on a failure

Edit tokens.json, never tokens.css.
"""
import json, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
DS = ROOT / 'design-system'
tokens = json.loads((DS / 'tokens.json').read_text())


def theme_block(theme):
    out = []
    for t in tokens['color']['tokens']:
        out.append(f"  --{t['name']}: {t['value'][theme]};")
    for t in tokens['shadow']['tokens']:
        out.append(f"  --{t['name']}: {t['value'][theme]};")
    for t in tokens['gradient']['tokens']:
        out.append(f"  --{t['name']}: {t['value'][theme]};")
    return out


def flat(group):
    return [f"  --{t['name']}: {t['value']};" for t in tokens[group]['tokens']]


def css():
    lines = [
        '/* GSB OS design tokens. Generated from design-system/tokens.json by',
        '   scripts/design-tokens.py; change the JSON, not this file.',
        '   Light is the default theme. Dark follows the OS setting unless the page sets data-theme. */',
        '',
        ':root {',
        *theme_block('light'),
        *flat('spacing'), *flat('radius'), *flat('motion'), *flat('layout'), *flat('breakpoint'),
        *[f"  --{f['name']}: {f['stack']};" for f in tokens['type']['families']],
        *[f"  --{s['name']}: {s['value']};" for s in tokens['type']['scale']],
        '  color-scheme: light;',
        '}',
        '',
        '@media (prefers-color-scheme: dark) {',
        '  :root:not([data-theme="light"]) {',
        *['  ' + l for l in theme_block('dark')],
        '    color-scheme: dark;',
        '  }',
        '}',
        '',
        ':root[data-theme="dark"] {',
        *theme_block('dark'),
        '  color-scheme: dark;',
        '}',
        '',
        '/* Reduced motion: every duration collapses, so components that use the',
        '   motion tokens stop moving without any extra rule. */',
        '@media (prefers-reduced-motion: reduce) {',
        '  :root {',
        *[f"    --{t['name']}: 0ms;" for t in tokens['motion']['tokens'] if t['name'].startswith('duration')],
        '  }',
        '}',
        '',
        '/* Type styles */',
    ]
    for g in tokens['type']['groups']:
        decl = [f"font-family: var(--{g['family']})", f"font-size: {g['size']}", f"line-height: {g['lineHeight']}", f"font-weight: {g['weight']}"]
        if g.get('tracking'):
            decl.append(f"letter-spacing: {g['tracking']}")
        if g.get('transform'):
            decl.append(f"text-transform: {g['transform']}")
        if g.get('numeric'):
            decl.append(f"font-variant-numeric: {g['numeric']}")
        lines.append(f".{g['name']} {{ {'; '.join(decl)}; }}")
    return '\n'.join(lines) + '\n'


# ---- contrast -------------------------------------------------------------
def rgb(hexv):
    h = hexv.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def lum(c):
    def ch(v):
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(v) for v in c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def ratio(a, b):
    la, lb = sorted((lum(rgb(a)), lum(rgb(b))), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def check():
    colors = {t['name']: t['value'] for t in tokens['color']['tokens']}
    grounds = ['surface', 'surface-raised', 'surface-sunken']
    text = ['ink', 'ink-muted', 'ink-subtle', 'link', 'link-hover', 'accent', 'success', 'danger', 'info',
            'cat-academic', 'cat-social', 'cat-sports', 'cat-career']
    nontext = ['border-strong', 'focus-ring', 'rating', 'warning', 'action']
    pairs = [(f, 'on-action', 4.5) for f in ('action', 'action-hover', 'cardinal')]
    pairs += [(g, t, 4.5) for g in grounds for t in text]
    pairs += [(g, n, 3.0) for g in grounds for n in nontext]
    fails = 0
    for theme in ('light', 'dark'):
        for bg, fg, need in pairs:
            r = ratio(colors[bg][theme], colors[fg][theme])
            if r < need:
                fails += 1
                print(f'FAIL {theme:5} {fg:>14} on {bg:<15} {r:5.2f} < {need}')
    print('contrast: all pairs pass' if not fails else f'contrast: {fails} failures')
    return fails


if __name__ == '__main__':
    if '--check' not in sys.argv:
        (DS / 'tokens.css').write_text(css())
        print('wrote design-system/tokens.css')
    sys.exit(1 if check() else 0)
