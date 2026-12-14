import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / 'scripts' / 'ci_weekly.py'


def stones(n, empty=0):
    """n stones; the first `empty` of them have no slabs."""
    return {'stones': [{'id': f's{i}', 'name': f'S{i}', 'slabs': [] if i < empty else [[1]]} for i in range(n)]}


def run_script(*args, env=None):
    return subprocess.run(
        [sys.executable, str(SCRIPT), *args], capture_output=True, text=True, encoding='utf-8',
        env={**os.environ, 'PYTHONIOENCODING': 'utf-8', 'GITHUB_STEP_SUMMARY': '', 'GITHUB_OUTPUT': '', **(env or {})})


class GateTests(unittest.TestCase):
    def run_gate(self, failed_pages=0, failed_images=0, catalog=100, after=None):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            (tmp / 'before.json').write_text(json.dumps(stones(100)), encoding='utf-8')
            (tmp / 'after.json').write_text(json.dumps(after or stones(100)), encoding='utf-8')
            (tmp / 'failed.txt').write_text(''.join(f'https://x/{i}\n' for i in range(failed_pages)), encoding='utf-8')
            (tmp / 'img.txt').write_text(''.join(f'https://x/{i}\n' for i in range(failed_images)), encoding='utf-8')
            return run_script('check', '--before', str(tmp / 'before.json'), '--after', str(tmp / 'after.json'),
                              '--failed', str(tmp / 'failed.txt'), '--failed-images', str(tmp / 'img.txt'),
                              '--attempted', '100', '--catalog', str(catalog))

    def assert_passes(self, result, *warned):
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        for text in warned:
            self.assertIn('::warning::', result.stdout)
            self.assertIn(text, result.stdout)

    def assert_stops(self, result):
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn('SAFETY GATE FAILED', result.stderr)
        self.assertIn('::error::', result.stdout)

    def test_clean_run_passes_without_warnings(self):
        result = self.run_gate()
        self.assert_passes(result)
        self.assertNotIn('::warning::', result.stdout)

    def test_some_failed_pages_do_not_throw_the_run_away(self):
        self.assert_passes(self.run_gate(failed_pages=40), 'не открылось 40 страниц')

    def test_most_pages_failed_stops_the_run(self):
        self.assert_stops(self.run_gate(failed_pages=60))

    def test_failed_photos_only_warn(self):
        self.assert_passes(self.run_gate(failed_images=60), 'не скачались фото 60 камней')

    def test_a_short_supplier_catalog_only_warns(self):
        self.assert_passes(self.run_gate(catalog=50), 'каталог поставщика отдал 50')

    def test_fewer_stones_than_before_stops_the_run(self):
        self.assert_stops(self.run_gate(after=stones(99)))

    def test_stones_losing_their_slabs_stops_the_run(self):
        self.assert_stops(self.run_gate(after=stones(100, empty=20)))


PY_TEST = '''import json
from pathlib import Path

def test_code():
    assert {code_ok}

def test_data():
    assert json.loads((Path(__file__).parent.parent / 'data.json').read_text()) == 'good'
'''


class CompareTestsTests(unittest.TestCase):
    """`tests`: only a failure that the new data brought stops the run."""

    def tree(self, root, data, code_ok):
        (root / 'tests').mkdir(parents=True)
        (root / 'data.json').write_text(json.dumps(data), encoding='utf-8')
        (root / 'tests' / 'test_x.py').write_text(PY_TEST.format(code_ok=code_ok), encoding='utf-8')
        (root / 'tests' / 'x.test.js').write_text(
            "const test = require('node:test'); const assert = require('node:assert');\n"
            f"test('markup # one', () => assert.ok({str(code_ok).lower()}));\n", encoding='utf-8')
        return root

    def compare(self, new_data, base_data, code_ok=True):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            new = self.tree(tmp / 'new', new_data, code_ok)
            base = self.tree(tmp / 'base', base_data, code_ok)
            output = tmp / 'output.txt'
            result = run_script('tests', '--new', str(new), '--base', str(base), env={'GITHUB_OUTPUT': str(output)})
            return result, output.read_text(encoding='utf-8') if output.exists() else ''

    def test_all_green(self):
        result, output = self.compare('good', 'good')
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertNotIn('old_failures=true', output)

    def test_a_test_broken_before_the_new_data_does_not_stop_the_run(self):
        result, output = self.compare('good', 'good', code_ok=False)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('old_failures=true', output)
        warnings = [line for line in result.stdout.splitlines() if line.startswith('::warning::')]
        self.assertTrue(any('test_code' in line for line in warnings), warnings)
        self.assertTrue(any('markup' in line for line in warnings), warnings)

    def test_a_test_broken_by_the_new_data_stops_the_run(self):
        result, _ = self.compare('bad', 'good')
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        errors = [line for line in result.stdout.splitlines() if line.startswith('::error::')]
        self.assertTrue(any('test_data' in line for line in errors), errors)

    def test_new_breakage_is_caught_beside_an_old_one(self):
        result, _ = self.compare('bad', 'good', code_ok=False)
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        errors = [line for line in result.stdout.splitlines() if line.startswith('::error::')]
        self.assertTrue(any('test_data' in line for line in errors), errors)
        self.assertFalse(any('test_code' in line for line in errors), errors)


class WorkflowOrderTests(unittest.TestCase):
    """2026-12-14: a run that lasted hours put back the site as it was when the run started. The code of
    the site and of the configurator is taken just before the build, never at the start of the job."""

    def setUp(self):
        self.yml = (SCRIPT.parent.parent / '.github' / 'workflows' / 'weekly-stones.yml').read_text(encoding='utf-8')

    def at(self, text):
        self.assertEqual(self.yml.count(text), 1, text)
        return self.yml.index(text)

    def test_the_site_is_taken_after_the_scrape_and_before_the_build(self):
        site = self.at('repository: sanuax/sayanmramor-site')
        self.assertGreater(site, self.at('- name: Scrape stones'))
        self.assertGreater(site, self.at('- name: Commit the new data'))
        self.assertLess(site, self.at('- name: Build the site for the domain'))

    def test_the_configurator_is_brought_up_to_date_before_the_build(self):
        commit = self.at('- name: Commit the new data')
        build = self.at('- name: Build the site for the domain')
        self.assertLess(commit, build)
        step = self.yml[commit:build]
        # the pull stands after the if/fi, so a week with no new data takes the newest code too
        self.assertGreater(step.index('git pull --rebase'), step.index(chr(10) + '          fi' + chr(10)))


if __name__ == '__main__':
    unittest.main()
