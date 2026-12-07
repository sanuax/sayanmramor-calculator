"""Helpers of the weekly stone update (.github/workflows/weekly-stones.yml).

  python scripts/ci_weekly.py queue --catalog <catalog.txt> --slabs data/slabs.json --out <queue.txt>
      The URLs to scrape: every stone of the supplier's catalog + every stone we already have
      (so a stone that left the catalog is still re-checked and, once its page stays empty,
      marked as not available by the scraper's own rule).

  python scripts/ci_weekly.py check --before <old slabs.json> --after data/slabs.json
        --failed <failed_urls.txt> [--failed-images <failed_image_urls.txt>] --attempted N --catalog N [--partial]
      The safety gate. Exits 1, and prints why, when the new data looks broken: then nothing
      is committed and nothing is uploaded to the hosting. What only means that some stones or
      photos were not fetched (they keep their old data) is a warning, not a stop.

  python scripts/ci_weekly.py tests --new <tree with the new data> --base <tree with the old data>
      Runs the tests on the new tree. A failure the old data gives too was not brought by the
      new data: a warning (and old_failures=true in $GITHUB_OUTPUT), the run goes on. A failure
      only the new data gives stops the run.

check and queue write a short report to $GITHUB_STEP_SUMMARY when it is set.
"""
import argparse
import json
import os
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

# Above this share of unopened pages the run itself is broken. Below it, the stones that failed
# simply keep their old data.
MAX_FAILED_PAGES = 0.50
WARN_FAILED = 0.05


def load_stones(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f).get('stones', [])


def summary(lines):
    text = '\n'.join(lines)
    print(text)
    target = os.environ.get('GITHUB_STEP_SUMMARY')
    if target:
        with open(target, 'a', encoding='utf-8') as f:
            f.write(text + '\n')


def read_urls(path):
    urls = []
    for line in Path(path).read_text(encoding='utf-8').splitlines():
        line = line.strip()
        if line and not line.startswith('#'):
            urls.append(line)
    return urls


def cmd_queue(args):
    catalog = set(read_urls(args.catalog))
    existing = {s['source_url'] for s in load_stones(args.slabs) if s.get('source_url')}
    queue = sorted(catalog | existing)
    Path(args.out).write_text('\n'.join(queue) + '\n', encoding='utf-8')
    summary([
        '### Очередь парсера',
        f'- в каталоге поставщика: {len(catalog)}',
        f'- уже есть у нас: {len(existing)}',
        f'- новых камней: {len(catalog - existing)}',
        f'- есть у нас, но нет в каталоге (проверим, остались ли они): {len(existing - catalog)}',
        f'- всего к проверке: {len(queue)}',
    ])
    out = os.environ.get('GITHUB_OUTPUT')
    if out:
        with open(out, 'a', encoding='utf-8') as f:
            f.write(f'catalog_count={len(catalog)}\nqueue_count={len(queue)}\n')


def usable(stone):
    return stone.get('available') is not False and bool(stone.get('slabs'))


def cmd_check(args):
    before = load_stones(args.before)
    after = load_stones(args.after)
    failed = len(read_urls(args.failed)) if Path(args.failed).exists() else 0
    problems = []

    if len(after) < len(before):
        problems.append(f'камней стало меньше: было {len(before)}, стало {len(after)}')
    bad = [s for s in after if not s.get('id') or not s.get('name')]
    if bad:
        problems.append(f'{len(bad)} камней без id или названия')
    ids = [s.get('id') for s in after]
    if len(ids) != len(set(ids)):
        problems.append('в каталоге есть повторяющиеся id')

    warnings = []
    if args.attempted and failed > args.attempted * MAX_FAILED_PAGES:
        problems.append(f'не открылось {failed} страниц из {args.attempted} (больше {int(MAX_FAILED_PAGES * 100)}%)')
    elif args.attempted and failed > args.attempted * WARN_FAILED:
        warnings.append(f'не открылось {failed} страниц из {args.attempted}: у этих камней остались прежние данные')

    if args.failed_images:
        failed_images = len(read_urls(args.failed_images)) if Path(args.failed_images).exists() else 0
        if args.attempted and failed_images > args.attempted * WARN_FAILED:
            warnings.append(f'не скачались фото {failed_images} камней из {args.attempted}: у них остались прежние фото')
    ok_before = sum(1 for s in before if usable(s))
    ok_after = sum(1 for s in after if usable(s))
    if not args.partial:
        if ok_after < ok_before * 0.9:
            problems.append(f'камней с плитами в наличии стало заметно меньше: {ok_before} -> {ok_after} (меньше 90%)')
        if before and args.catalog < len(before) * args.min_catalog:
            warnings.append(f'каталог поставщика отдал {args.catalog} камней при {len(before)} у нас '
                            f'(меньше {int(args.min_catalog * 100)}%): новые камни могли не найтись, '
                            'возможно, изменилась вёрстка сайта поставщика')

    summary([
        '### Проверка данных',
        f'- камней: {len(before)} -> {len(after)}',
        f'- с плитами в наличии: {ok_before} -> {ok_after}',
        f'- страниц не открылось: {failed} из {args.attempted}',
        '- итог: ' + ('ОШИБКА' if problems else 'данные в порядке'),
    ] + [f'  - {p}' for p in problems] + [f'- внимание: {w}' for w in warnings])
    for w in warnings:
        print(f'::warning::{w}')
    for p in problems:
        print(f'::error::{p}')
    if problems:
        print('SAFETY GATE FAILED:', '; '.join(problems), file=sys.stderr)
        sys.exit(1)


def node_failures(output):
    """Names of the failed tests in `node --test --test-reporter=tap` output."""
    names = Counter()
    for line in output.splitlines():
        m = re.match(r'\s*not ok \d+ - (.*)$', line)
        if m and not re.search(r'(?<!\\)# (SKIP|TODO)\b', m.group(1), re.IGNORECASE):
            names[m.group(1).strip()] += 1
    return names


def pytest_failures(output):
    """Names of the failed tests in `pytest -q -rfE` output."""
    names = Counter()
    for line in output.splitlines():
        m = re.match(r'(?:FAILED|ERROR) (.+?)(?: - .*)?$', line)
        if m:
            names[m.group(1).strip()] += 1
    return names


def run_suite(root):
    """The Node and Python tests of the tree at `root` -> (failed test names, their output)."""
    root = Path(root)
    suites = []
    js = sorted(p.relative_to(root).as_posix() for p in root.glob('tests/*.test.js'))
    if js:
        suites.append(('node', ['node', '--test', '--test-reporter=tap', *js], node_failures))
    if any(root.glob('tests/test_*.py')):
        suites.append(('pytest', [sys.executable, '-m', 'pytest', 'tests', '-q', '-rfE', '-p', 'no:cacheprovider'],
                       pytest_failures))
    failures, logs = Counter(), []
    for label, command, parse in suites:
        result = subprocess.run(command, cwd=root, capture_output=True, text=True, encoding='utf-8', errors='replace')
        output = result.stdout + result.stderr
        print(f'{label}: код {result.returncode}')
        if result.returncode == 0:
            continue
        logs.append(output)
        found = parse(output) or Counter({'тесты не запустились': 1})
        failures.update({f'{label}: {name}': count for name, count in found.items()})
    return failures, logs


def cmd_tests(args):
    after, logs = run_suite(args.new)
    if not after:
        summary(['### Тесты', '- все прошли'])
        return
    for log in logs:
        print(log)
    print('--- тот же код со старыми данными ---')
    before, _ = run_suite(args.base)
    brought = after - before
    old = after & before
    summary(['### Тесты'] + [f'- сломано новыми данными: {n}' for n in brought]
            + [f'- было сломано и без новых данных (камни не при чём): {n}' for n in old])
    for name in list(old)[:20]:
        print(f'::warning::тест не прошёл и на старых данных: {name}')
    for name in list(brought)[:20]:
        print(f'::error::тест сломан новыми данными: {name}')
    if brought:
        sys.exit(1)
    out = os.environ.get('GITHUB_OUTPUT')
    if out:
        with open(out, 'a', encoding='utf-8') as f:
            f.write('old_failures=true\n')


def main():
    # the workflow and the tests read UTF-8, whatever the console of this machine is
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding='utf-8', errors='replace')
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest='cmd', required=True)
    q = sub.add_parser('queue')
    q.add_argument('--catalog', required=True)
    q.add_argument('--slabs', required=True)
    q.add_argument('--out', required=True)
    c = sub.add_parser('check')
    c.add_argument('--before', required=True)
    c.add_argument('--after', required=True)
    c.add_argument('--failed', required=True)
    c.add_argument('--failed-images')
    c.add_argument('--attempted', type=int, required=True)
    c.add_argument('--catalog', type=int, default=0)
    c.add_argument('--min-catalog', type=float, default=0.8)
    c.add_argument('--partial', action='store_true')
    t = sub.add_parser('tests')
    t.add_argument('--new', required=True)
    t.add_argument('--base', required=True)
    args = p.parse_args()
    {'queue': cmd_queue, 'check': cmd_check, 'tests': cmd_tests}[args.cmd](args)


if __name__ == '__main__':
    main()
