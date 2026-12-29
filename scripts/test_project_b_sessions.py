"""Offline lifecycle checks. No network, real tokens, or persistent fixtures."""
import io
import unittest
import uuid
from unittest.mock import MagicMock, Mock, patch
import project_b_sessions as sessions
from project_b_accessibility import scan
from project_b_academics import validate_report
from project_b_coursework import verify_history
from project_b_recordings import verify_activity
from project_b_family import verify_report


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
    @patch.dict(sessions.os.environ, {'MENTORA_AXE':'1'})
    def test_accessibility_fails_on_either_width_and_restores_viewport(self):
        for failure in [{'violations':[['label',1]],'overflow':False},{'violations':[],'overflow':True}]:
            page=Mock(url='http://127.0.0.1:3131/forum',viewport_size={'width':1280,'height':720})
            page.evaluate.side_effect=[True,failure,{'violations':[],'overflow':False}]
            with patch('builtins.print'), self.assertRaisesRegex(RuntimeError,'Accessibility regression'):
                scan(page,'forum')
            page.set_viewport_size.assert_called_with(page.viewport_size)
            self.assertEqual(page.evaluate.call_count,3)

    @patch.dict(sessions.os.environ, {'MENTORA_AXE':'1'})
    def test_accessibility_refuses_external_pages(self):
        page=Mock(url='https://example.invalid/')
        with self.assertRaisesRegex(RuntimeError,'local portal'):
            scan(page,'external')
        page.evaluate.assert_not_called()

    def test_m3_report_rejects_wrong_scope_and_duplicate_history(self):
        row = dict(student_id='learner', class_id='course', history=[dict(mark='late')])
        report = dict(totals=dict(groups=1, present=0, late=1, absent=0, excused=0), rows=[row])
        validate_report(report, 'learner', 'course')
        for learner, course in [('other','course'), ('learner','other')]:
            with self.assertRaisesRegex(RuntimeError, 'history or scope'):
                validate_report(report, learner, course)
        row['history'].append(dict(mark='absent'))
        with self.assertRaisesRegex(RuntimeError, 'history or scope'):
            validate_report(report, 'learner', 'course')
        report['totals']['absent'] = 1
        with self.assertRaisesRegex(RuntimeError, 'totals'):
            validate_report(report, 'learner', 'course')

    def test_m4_history_requires_both_revisions_and_feedback(self):
        latest = dict(id='new', revision=2, answer='Second answer', state='marked',
                      score=8, feedback='Strong reasoning', revision_feedback='Include units')
        first = dict(id='old', revision=1, answer='First answer', state='returned',
                     score=None, feedback='Show your steps')
        verify_history([latest, first], 'old', 'new')
        for invalid in ([latest], [first,latest], [dict(latest,score=9),first],
                        [dict(latest,revision_feedback=None),first], [latest,dict(first,feedback=None)], [latest,latest]):
            with self.assertRaises(RuntimeError):
                verify_history(invalid,'old','new')

    @patch.dict(sessions.os.environ, {'NEXT_PUBLIC_SUPABASE_URL': sessions.PROJECT,
        'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'sb_publishable_fixture',
        'mentora_m4_temporary':'synthetic'}, clear=True)
    @patch.object(sessions.sys, 'argv', ['test', '--family'])
    def test_family_failure_triggers_bans_and_suspensions(self):
        self.check_run_failure('m4','project_b_family.family_checks',3)

    def test_family_fields_and_isolation(self):
        report='Family physics 1 of 1 recordings completed Family practice 8 / 10 Clear reasoning Family quiz 4 points'
        verify_report(report,True)
        verify_report('No active classes.',False)
        for text,visible in [(report,False),('No scores',True),(report+' Private submission',True),
                             (report+' Private exam answer',True),('Unpublished task',False)]:
            with self.assertRaises(RuntimeError):
                verify_report(text,visible)

    @patch.dict(sessions.os.environ, {'NEXT_PUBLIC_SUPABASE_URL': sessions.PROJECT,
        'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'sb_publishable_fixture',
        'mentora_m4_temporary':'synthetic'}, clear=True)
    @patch.object(sessions.sys, 'argv', ['test', '--notices'])
    def test_notices_failure_triggers_bans_and_suspensions(self):
        self.check_run_failure('m4','project_b_notices.notices',3)

    @patch.dict(sessions.os.environ, {'NEXT_PUBLIC_SUPABASE_URL': sessions.PROJECT,
        'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'sb_publishable_fixture',
        'mentora_m4_temporary':'synthetic'}, clear=True)
    @patch.object(sessions.sys, 'argv', ['test', '--discussion'])
    def test_discussion_failure_triggers_bans_and_suspensions(self):
        self.check_run_failure('m4','project_b_discussion.discussion',2)

    @patch.dict(sessions.os.environ, {'NEXT_PUBLIC_SUPABASE_URL': sessions.PROJECT,
        'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'sb_publishable_fixture',
        'mentora_m4_temporary':'synthetic'}, clear=True)
    @patch.object(sessions.sys, 'argv', ['test', '--recordings'])
    def test_recordings_failure_triggers_bans_and_suspensions(self):
        self.check_run_failure('m4','project_b_recordings.recordings')

    def test_recording_audit_counts_views_and_one_completion(self):
        rows = [{'action':'recording_view'}]*3 + [{'action':'recording_completed'}]
        verify_activity(rows)
        for bad in [rows[:-1],rows[1:],rows+rows[-1:],rows+rows[:1]]:
            with self.assertRaises(RuntimeError):
                verify_activity(bad)

    @patch.dict(sessions.os.environ, {'NEXT_PUBLIC_SUPABASE_URL': sessions.PROJECT,
        'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'sb_publishable_fixture',
        'mentora_m4_temporary':'synthetic'}, clear=True)
    @patch.object(sessions.sys, 'argv', ['test', '--m4'])
    def test_m4_failure_triggers_bans_and_suspensions(self):
        self.check_run_failure('m4','project_b_coursework.coursework')

    @patch.dict(sessions.os.environ, {'NEXT_PUBLIC_SUPABASE_URL': sessions.PROJECT,
        'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'sb_publishable_fixture',
        'mentora_m3_temporary':'synthetic'}, clear=True)
    @patch.object(sessions.sys, 'argv', ['test', '--m3'])
    def test_m3_failure_triggers_bans_and_suspensions(self):
        self.check_run_failure('m3','project_b_academics.academics')

    def check_run_failure(self, milestone, journey, count=2):
        backend = LocalAdmin()
        def call(method, path, body=None):
            if path.startswith('/auth/v1/admin/users?'):
                return {'users':[]}
            if path.startswith('/rest/v1/organisations?'):
                return []
            return backend(method, path, body)
        with patch.object(sessions, 'admin_api', return_value=call), patch('builtins.print'), \
             patch.object(sessions, 'local_portal'), patch('playwright.sync_api.sync_playwright'), \
             patch.object(sessions, 'browser_preflight'), \
             patch.object(sessions, 'login', return_value=(Mock(),None)), \
             patch(journey,side_effect=RuntimeError('simulated failure')):
            with self.assertRaisesRegex(RuntimeError,'simulated failure'):
                sessions.main()
        self.assertNotIn('mentora_'+milestone+'_temporary', sessions.os.environ)
        self.assertEqual(len(backend.users), count)
        for uid, user in backend.users.items():
            self.assertTrue(user['app_metadata']['mentora_run'].startswith(milestone+'-'))
            self.assertTrue(user['banned_until'])
            self.assertEqual([r['status'] for r in backend.members[uid]], ['suspended']*2)

    @patch.dict(sessions.os.environ, {'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'fixture'}, clear=True)
    @patch.object(sessions.urllib.request,'build_opener')
    def test_logout_requires_specific_refresh_denial(self, build):
        opener = build.return_value
        opener.open.return_value = MagicMock()
        with self.assertRaisesRegex(RuntimeError,'refreshed after logout'):
            sessions.verify_revocation('synthetic')
        for error in ['bad_jwt','refresh_token_not_found']:
            body=io.BytesIO(sessions.json.dumps({'error_code':error}).encode())
            opener.open.side_effect=sessions.urllib.error.HTTPError('',400,'denied',{},body)
            if error=='bad_jwt':
                with self.assertRaisesRegex(RuntimeError,'unconfirmed'):
                    sessions.verify_revocation('synthetic')
            else:
                sessions.verify_revocation('synthetic')
        req=opener.open.call_args.args[0]
        self.assertEqual(req.full_url,sessions.PROJECT+'/auth/v1/token?grant_type=refresh_token')
        self.assertEqual(req.get_header('Apikey'),'fixture')

    @patch.dict(sessions.os.environ, {'NEXT_PUBLIC_SUPABASE_URL': sessions.PROJECT,
        'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'sb_publishable_fixture',
        'mentora_m2_temporary':'temporary-binding'}, clear=True)
    @patch.object(sessions.sys, 'argv', ['test', '--check'])
    def test_temporary_binding_removed_and_ambiguous_config_rejected(self):
        call = Mock(side_effect=[{'users': []}, []])
        with patch.object(sessions, 'admin_api', return_value=call) as connect, patch('builtins.print'):
            sessions.main()
            connect.assert_called_once_with('temporary-binding')
            self.assertNotIn('mentora_m2_temporary', sessions.os.environ)
            sessions.os.environ.update(mentora_m2_temporary='one', MENTORA_PROJECT_B_ADMIN_KEY='two')
            with self.assertRaisesRegex(RuntimeError, 'only one'):
                sessions.main()
            self.assertEqual(connect.call_count, 1)
            self.assertNotIn('mentora_m2_temporary', sessions.os.environ)
            self.assertNotIn('MENTORA_PROJECT_B_ADMIN_KEY', sessions.os.environ)

    @patch.dict(sessions.os.environ, {}, clear=True)
    def test_wrong_project_and_missing_secret_never_connect(self):
        with patch.object(sessions, 'admin_api') as connect:
            for target in ['https://example.invalid',sessions.PROJECT]:
                sessions.os.environ.update(NEXT_PUBLIC_SUPABASE_URL=target,
                    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_fixture')
                with self.assertRaises(RuntimeError):
                    sessions.main()
            connect.assert_not_called()

    @patch.dict(sessions.os.environ, {'NEXT_PUBLIC_SUPABASE_URL': sessions.PROJECT,
        'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'sb_publishable_fixture',
        'MENTORA_PROJECT_B_ADMIN_KEY':'opaque-proxy-binding'}, clear=True)
    @patch.object(sessions.sys, 'argv', ['test', '--check'])
    def test_proxy_binding_checked_with_read_only_calls(self):
        call=Mock(side_effect=[{'users':[]},[]])
        with patch.object(sessions,'admin_api',return_value=call), patch('builtins.print'):
            sessions.main()
        self.assertEqual([c.args[0] for c in call.call_args_list],['GET','GET'])
        self.assertTrue(call.call_args_list[0].args[1].startswith('/auth/v1/admin/users?'))
        self.assertNotIn('MENTORA_PROJECT_B_ADMIN_KEY',sessions.os.environ)

    @patch.dict(sessions.os.environ, {'NEXT_PUBLIC_SUPABASE_URL': sessions.PROJECT,
        'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'sb_publishable_fixture',
        'MENTORA_PROJECT_B_ADMIN_KEY':'unusable-binding'}, clear=True)
    @patch.object(sessions.sys, 'argv', ['test', '--run'])
    def test_auth_rejection_stops_before_setup(self):
        call=Mock(side_effect=sessions.urllib.error.HTTPError('',403,'denied',{},None))
        with patch.object(sessions,'admin_api',return_value=call), patch.object(sessions,'Fixtures') as fixtures:
            with self.assertRaisesRegex(RuntimeError,'HTTP 403'):
                sessions.main()
            fixtures.assert_not_called()
        self.assertEqual(call.call_count,1)

    @patch.dict(sessions.os.environ, {'NEXT_PUBLIC_SUPABASE_URL': sessions.PROJECT,
        'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'sb_publishable_fixture',
        'MENTORA_PROJECT_B_ADMIN_KEY':'unregistered-binding'}, clear=True)
    @patch.object(sessions.sys, 'argv', ['test', '--run'])
    def test_unregistered_key_stops_without_exposing_response(self):
        body = io.BytesIO(b'{"message":"Unregistered API key","hint":"private test detail"}')
        call = Mock(side_effect=sessions.urllib.error.HTTPError('',401,'denied',{},body))
        with patch.object(sessions,'admin_api',return_value=call), patch.object(sessions,'Fixtures') as fixtures:
            with self.assertRaises(RuntimeError) as error:
                sessions.main()
            self.assertEqual(str(error.exception), 'Project B preflight rejected with HTTP 401 (unregistered API key)')
            fixtures.assert_not_called()
        self.assertEqual(call.call_count,1)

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
