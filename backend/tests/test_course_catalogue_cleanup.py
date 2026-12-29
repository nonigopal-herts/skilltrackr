"""Offline orchestration regressions; real DB verification runs in Codespaces."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

PATH = Path(__file__).resolve().parents[1] / "scripts/cleanup_course_catalogue.py"
SPEC = importlib.util.spec_from_file_location("cleanup", PATH)
cleanup = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(cleanup)


def fixture(legacy=255, actions=0):
    return {
        'legacy_courses': legacy, 'legacy_vectors': legacy, 'legacy_actions': actions,
        'legacy_digest': 'old', 'legacy_vector_digest': 'old-vectors', 'legacy_action_digest': 'old-actions',
        'verified_courses': 150, 'verified_vectors': 150, 'active_courses': 150,
        'active_verified': 150, 'active_legacy': 0, 'other_courses': 0,
        'preserved': {'users': {'count': 1, 'digest': 'fixture'}}
    }


class CleanupTests(unittest.TestCase):
    def test_preflight_validation(self):
        cleanup.validate(fixture())
        cleanup.validate(fixture(0), clean=True)
        for field, value in [('legacy_courses', 254), ('active_legacy', 1),
                             ('verified_courses', 149), ('active_verified', 149),
                             ('verified_vectors', 149), ('other_courses', 1),
                             ('active_courses', 151), ('preserved', {})]:
            data = fixture()
            data[field] = value
            with self.subTest(field=field), self.assertRaises(RuntimeError):
                cleanup.validate(data)

    def test_check_never_backs_up_or_deletes(self):
        with patch.object(cleanup, 'state', return_value=fixture()), \
             patch.object(cleanup, 'create_backup') as backup, \
             patch.object(cleanup, 'psql') as delete:
            cleanup.run('check')
            backup.assert_not_called()
            delete.assert_not_called()

    def test_legacy_feedback_requires_explicit_consent(self):
        with patch.object(cleanup, 'require_stopped_application'), \
             patch.object(cleanup, 'state', return_value=fixture(actions=3)), \
             patch.object(cleanup, 'create_backup') as backup, \
             patch.object(cleanup, 'psql') as delete:
            with self.assertRaisesRegex(RuntimeError, 'Legacy course actions exist'):
                cleanup.run('apply')
            backup.assert_not_called()
            delete.assert_not_called()

    def test_backup_failure_does_not_delete(self):
        with patch.object(cleanup, 'require_stopped_application'), \
             patch.object(cleanup, 'state', return_value=fixture()), \
             patch.object(cleanup, 'create_backup', side_effect=RuntimeError('backup failed')), \
             patch.object(cleanup, 'psql') as delete:
            with self.assertRaisesRegex(RuntimeError, 'backup failed'):
                cleanup.run('apply')
            delete.assert_not_called()

    def test_apply_backup_first_and_check_after(self):
        events = []
        before, after = fixture(actions=2), fixture(0)
        with tempfile.TemporaryDirectory() as directory, \
             patch.object(cleanup, 'require_stopped_application'), \
             patch.object(cleanup, 'state', side_effect=[before, after]), \
             patch.object(cleanup, 'create_backup', side_effect=lambda s: events.append('backup') or Path(directory)), \
             patch.object(cleanup, 'psql', side_effect=lambda sql, expected: events.append('delete') or after) as delete:
            cleanup.run('apply', allow_legacy_actions=True)
            self.assertEqual(events, ['backup', 'delete'])
            self.assertEqual(delete.call_args.kwargs['expected'], before)
            self.assertTrue((Path(directory)/'cleanup-result.json').exists())

    def test_clean_idempotent(self):
        with patch.object(cleanup, 'require_stopped_application'), \
             patch.object(cleanup, 'state', return_value=fixture(0)), \
             patch.object(cleanup, 'create_backup') as backup, \
             patch.object(cleanup, 'psql') as delete:
            cleanup.run('apply')
            cleanup.run('verify')
            backup.assert_not_called()
            delete.assert_not_called()

    def test_protected_mismatch_refused(self):
        after = fixture(0)
        after['preserved'] = {'users': {'count': 0, 'digest': 'changed'}}
        with tempfile.TemporaryDirectory() as directory, \
             patch.object(cleanup, 'require_stopped_application'), \
             patch.object(cleanup, 'state', return_value=fixture()), \
             patch.object(cleanup, 'create_backup', return_value=Path(directory)), \
             patch.object(cleanup, 'psql', return_value=after):
            with self.assertRaisesRegex(RuntimeError, 'protected-record difference'):
                cleanup.run('apply')


if __name__ == '__main__':
    unittest.main()
