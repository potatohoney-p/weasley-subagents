"""Measure how much of this fork still matches upstream pi-subagents.

Usage:
    python3 -I measure_upstream_overlap.py <fork_repo> <fork_rev> <upstream_repo> <upstream_rev> [k]

Both trees are read from git objects (not from working-tree files). Text is
normalized on both sides: UTF-8 BOM removed, CRLF/CR converted to LF, trailing
whitespace stripped, and the brand token in front of "subagent"
("weasley"/"pi", e.g. weasley-subagents, WEASLEY_SUBAGENT_*) replaced with a
neutral token in both file contents and paths.

Method A compares normalized SHA-256 digests of files at the same normalized path.
Method B counts tokens covered by a k-token shingle (default k=12) that also
occurs anywhere in the upstream tree; package-lock.json and binary files are
excluded. Uncovered tokens are an upper bound for text written in this fork:
they also include license text, governance documents and the rewritten README.
Method C compares declared identifiers in src/ and test titles in test/.

Requires only git and the Python standard library.
"""
import hashlib
import json
import re
import subprocess
import sys
from collections import defaultdict

BRAND = re.compile(r'(?i)(weasley|(?<![A-Za-z0-9])pi)(?=[-_]?subagent)')
TOK = re.compile(r'[A-Za-z_$][A-Za-z0-9_$]*|\d+|\S')


def tree(repo, rev):
    out = subprocess.run(['git', '-C', repo, 'ls-tree', '-r', '-z', rev], capture_output=True, check=True).stdout
    res = {}
    for ent in out.split(b'\0'):
        if not ent:
            continue
        meta, path = ent.split(b'\t', 1)
        mode, typ, sha = meta.split()
        if typ == b'blob':
            res[path.decode('utf-8')] = sha.decode()
    return res


def blobs(repo, shas):
    p = subprocess.Popen(['git', '-C', repo, 'cat-file', '--batch'], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    data = {}
    for s in shas:
        p.stdin.write((s + '\n').encode())
        p.stdin.flush()
        hdr = p.stdout.readline().split()
        size = int(hdr[2])
        data[s] = p.stdout.read(size)
        p.stdout.read(1)
    p.stdin.close()
    p.wait()
    return data


def norm_text(b):
    try:
        t = b.decode('utf-8-sig')
    except UnicodeDecodeError:
        return None
    t = t.replace('\r\n', '\n').replace('\r', '\n')
    t = '\n'.join(line.rstrip() for line in t.split('\n')).rstrip('\n')
    return BRAND.sub('BRAND', t)


def norm_path(p):
    return BRAND.sub('BRAND', p)


def bucket(p):
    if p.startswith('src/'):
        return 'src'
    if p.startswith('test/'):
        return 'test'
    return 'other'


def load(repo, rev):
    t = tree(repo, rev)
    raw = blobs(repo, set(t.values()))
    files = {}
    for p, s in t.items():
        b = raw[s]
        files[norm_path(p)] = (p, b, norm_text(b))
    return files


def shingles(tokens, k):
    return [hash(tuple(tokens[i:i + k])) for i in range(len(tokens) - k + 1)]


DECL = re.compile(r'(?:^|\s)(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s*\*?\s*([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*)|interface\s+([A-Za-z_$][\w$]*)|type\s+([A-Za-z_$][\w$]*)\s*[=<]|(?:const|let)\s+([A-Za-z_$][\w$]*)\s*[=:])', re.M)
TITLE = re.compile(r'\b(?:it|test|describe)(?:\.only|\.skip)?\(\s*(["\'`])(.+?)\1')


def decls(files, prefix, title=False):
    out = defaultdict(set)
    for np_, (p, b, t) in files.items():
        if t is None or not np_.startswith(prefix):
            continue
        if not (np_.endswith('.ts') or np_.endswith('.mjs') or np_.endswith('.js')):
            continue
        if title:
            for m in TITLE.finditer(t):
                out[m.group(2)].add(np_)
        else:
            for m in DECL.finditer(t):
                n = next(g for g in m.groups() if g)
                out[n].add(np_)
    return out


def main():
    wrepo, wrev, urepo, urev = sys.argv[1:5]
    k = int(sys.argv[5]) if len(sys.argv) > 5 else 12
    W = load(wrepo, wrev)
    U = load(urepo, urev)

    # Method A: normalized SHA-256 by (brand-neutral) path
    cats = defaultdict(list)
    u_hashes = {}
    for np_, (p, b, t) in U.items():
        u_hashes[np_] = hashlib.sha256((t if t is not None else b.hex()).encode()).hexdigest()
    u_hashset = set(u_hashes.values())
    for np_, (p, b, t) in W.items():
        h = hashlib.sha256((t if t is not None else b.hex()).encode()).hexdigest()
        if np_ in U:
            cats['identical' if u_hashes[np_] == h else 'differs'].append(p)
        else:
            cats['fork_only_path_hash_in_upstream' if h in u_hashset else 'fork_only'].append(p)
    for np_, (p, b, t) in U.items():
        if np_ not in W:
            cats['upstream_only'].append(p)
    print(f'== {wrev} vs {urev} ==')
    print('Method A (normalized SHA-256 by path):', {c: len(v) for c, v in cats.items()}, 'fork files:', len(W), 'upstream files:', len(U))
    for c in ('differs', 'fork_only', 'upstream_only', 'fork_only_path_hash_in_upstream'):
        print(f'  {c}:', sorted(cats[c]))

    # Method B: token shingle coverage, path-agnostic, against the whole upstream tree
    uset = set()
    for np_, (p, b, t) in U.items():
        if t is None or np_.endswith('package-lock.json'):
            continue
        uset.update(shingles(TOK.findall(t), k))
    agg = defaultdict(lambda: [0, 0])
    perfile = []
    for np_, (p, b, t) in W.items():
        if t is None or np_.endswith('package-lock.json'):
            continue
        toks = TOK.findall(t)
        cov = [False] * len(toks)
        for i, h in enumerate(shingles(toks, k)):
            if h in uset:
                for j in range(i, i + k):
                    cov[j] = True
        c = sum(cov)
        n = len(toks)
        for key in (bucket(np_), 'ALL'):
            agg[key][0] += c
            agg[key][1] += n
        if n and c / n < 0.95:
            perfile.append((p, n - c, n))
    print(f'Method B (k={k} token-shingle coverage vs whole upstream tree, excl. package-lock.json, text files):')
    for key in ('src', 'test', 'other', 'ALL'):
        c, n = agg[key]
        print(f'  {key}: {c}/{n} tokens covered = {100 * c / n:.2f}%  uncovered={n - c} ({100 * (n - c) / n:.2f}%)')
    perfile.sort(key=lambda x: -x[1])
    print('  files with <95% coverage (path, uncovered tokens, total tokens):')
    for p, u, n in perfile[:40]:
        print(f'    {p}\t{u}\t{n}')

    # Method C: declared identifiers in src/, test titles in test/
    wd, ud = decls(W, 'src/'), decls(U, 'src/')
    new_names = sorted(set(wd) - set(ud))
    print(f'Method C: src declared names fork={len(wd)} upstream={len(ud)} shared={len(set(wd) & set(ud))} fork-only={len(new_names)} upstream-only={len(set(ud) - set(wd))}')
    print('  fork-only src names:', new_names)
    wt, ut = decls(W, 'test/', True), decls(U, 'test/', True)
    new_t = sorted(set(wt) - set(ut))
    print(f'  test titles fork={len(wt)} upstream={len(ut)} shared={len(set(wt) & set(ut))} fork-only={len(new_t)}')
    if len(sys.argv) > 6:
        with open(sys.argv[6], 'w', encoding='utf-8') as fh:
            json.dump({'new_src_names': new_names, 'new_test_titles': new_t}, fh, indent=2)


main()
