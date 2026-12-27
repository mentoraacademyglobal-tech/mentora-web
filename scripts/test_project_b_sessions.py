"""Offline lifecycle checks. No network, real tokens, or persistent fixtures."""
import unittest
import uuid
from unittest.mock import patch
import project_b_sessions as sessions


class LocalAdmin:
    def __init__(self):
        self.users = {}
        self.members = {}
        self.fail_first_ban = False
        self.reject_members = False
        self.ignore_suspension = False

    def __call__(self, method, path, body=None):
        if method == 'POST':
            uid = str(uuid.uuid4())
            if path == '/rest/v1/organisations':
                return [{'id': uid}]
            if path == '/auth/v1/admin/users':
                self.users[uid] = dict(body, id=uid)
                return self.users[uid]
            if path == '/rest/v1/memberships':
                if self.reject_members:
                    raise RuntimeError('injected membership error')
                self.members[body[0]['user_id']] = body
                return body
        if path.startswith('/auth/v1/admin/users/'):
            user = self.users[path.split('/')[-1]]
            if method == 'PUT':
                if self.fail_first_ban:
                    self.fail_first_ban = False
                    raise RuntimeError('injected ban failure')
                user.update(body)
                user['banned_until'] = '2099-01-01T00:00:00Z' if body['ban_duration']!='none' else None
            return user
        if path.startswith('/rest/v1/memberships?user_id=eq.'):
            uid = path.split('eq.')[1].split('&')[0]
            rows = self.members.get(uid, [])
            if method == 'PATCH' and not self.ignore_suspension:
                for row in rows:
                    row.update(body)
            return rows
        raise AssertionError('Unexpected operation')


class SafetyTests(unittest.TestCase):
    @patch.dict(sessions.os.environ, {}, clear=True)
    def test_wrong_project_and_missing_secret_never_connect(self):
        with patch.object(sessions, 'admin_api') as connect:
            for target in ['https://example.invalid',sessions.PROJECT]:
                sessions.os.environ.update(NEXT_PUBLIC_SUPABASE_URL=target,
                    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_fixture')
                with self.assertRaises(RuntimeError):
                    sessions.main()
            connect.assert_not_called()

    @patch('project_b_sessions.time.sleep')
    def test_cleanup_retries_and_rotates_both_passwords(self, _sleep):
        backend = LocalAdmin()
        fx = sessions.Fixtures(backend)
        fx.create()
        backend.fail_first_ban = True
        fx.close()
        self.assertEqual(len(fx.users), 2)
        for uid,email,password in fx.users.values():
            self.assertTrue(email.endswith('@example.invalid'))
            self.assertTrue(backend.users[uid]['banned_until'])
            self.assertNotEqual(backend.users[uid]['password'], password)
            self.assertEqual([r['status'] for r in backend.members[uid]], ['suspended']*2)

    def test_partial_setup_still_bans_user(self):
        backend = LocalAdmin()
        backend.reject_members = True
        fx = sessions.Fixtures(backend)
        with self.assertRaisesRegex(RuntimeError, 'membership error'):
            try:
                fx.create()
            finally:
                fx.close()
        self.assertEqual(len(backend.users), 1)
        self.assertTrue(next(iter(backend.users.values()))['banned_until'])

    @patch('project_b_sessions.time.sleep')
    def test_silent_failure_cannot_pass_cleanup(self, _sleep):
        backend = LocalAdmin()
        fx = sessions.Fixtures(backend)
        fx.create()
        backend.ignore_suspension = True
        with self.assertRaisesRegex(RuntimeError,'student verify, manager verify'):
            fx.close()
        self.assertTrue(all(u['banned_until'] for u in backend.users.values()))


if __name__=='__main__':
    unittest.main()
