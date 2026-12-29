"""Opt-in Project B browser checks. Run from the repository root with --run (M2), --m3, --m4, --recordings, --notices, --discussion or --family.

Use clean, local Next builds. Never pass admin credentials to a portal, Chromium
or a command argument. Only the new run's synthetic IDs can be changed.
"""
import datetime as dt
import json
import os
import secrets
import signal
import sys
import time
import urllib.error
import urllib.request
import uuid
from contextlib import ExitStack, contextmanager
from pathlib import Path
from subprocess import DEVNULL, Popen, run
from tempfile import TemporaryDirectory

PROJECT = 'https://xqdnmvnzrgawadooshhl.supabase.co'
PORTS = {'student': 3131, 'manager': 3132}
ROOT = Path(__file__).resolve().parents[1]


def check(ok, label):
    if not ok:
        raise RuntimeError(label)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def admin_api(key):
    opener = urllib.request.build_opener(NoRedirect)

    def call(method, path, body=None):
        check(path.startswith(('/auth/v1/admin/users', '/rest/v1/')), 'Invalid endpoint')
        req = urllib.request.Request(PROJECT + path, method=method, headers={
            'apikey': key, 'Content-Type': 'application/json', 'Prefer': 'return=representation'
        }, data=json.dumps(body).encode() if body is not None else None)
        with opener.open(req, timeout=20) as response:
            return json.loads(response.read() or 'null')
    return call


class Fixtures:
    def __init__(self, call, milestone="m2"):
        self.call = call
        self.tag = milestone + '-' + secrets.token_hex(8)
        self.users = {}
        self.orgs = []
        self.provisioned = set()

    def create(self, *, family=False):
        for suffix in ['first', 'second']:
            row, = self.call('POST', '/rest/v1/organisations', {
                'name': self.tag + ' synthetic ' + suffix, 'slug': self.tag + '-' + suffix})
            self.orgs.append(str(uuid.UUID(row['id'])))
        accounts = [('student', ['student', 'student']), ('manager', ['admin', 'teacher'])]
        if family:
            accounts.append(('parent', ['parent', 'parent']))
        for kind, roles in accounts:
            email = self.tag + '-' + kind + '@example.invalid'
            password = secrets.token_urlsafe(32) + 'a1!'
            # Start banned. Only activate after recording the returned ID and
            # provisioning memberships, so a failed setup cannot leave login open.
            result = self.call('POST', '/auth/v1/admin/users', {
                'email': email, 'email_confirm': True, 'password': password,
                'ban_duration': '876000h', 'app_metadata': {'mentora_run': self.tag}})
            uid = str(uuid.UUID(result['id']))
            self.users[kind] = (uid, email, password)
            check(result.get('email') == email, 'Unexpected synthetic identity')
            self.call('POST', '/rest/v1/memberships', [
                {'user_id': uid, 'organisation_id': org, 'role': role, 'status': 'active'}
                for org, role in zip(self.orgs, roles)])
            self.provisioned.add(uid)
        for uid, _, _ in self.users.values():
            self.call('PUT', '/auth/v1/admin/users/' + uid, {'ban_duration': 'none'})

    def change(self, kind, **fields):
        uid = self.users[kind][0]
        path = '/rest/v1/memberships?user_id=eq.' + uid + '&organisation_id=eq.' + self.orgs[0]
        row, = self.call('PATCH', path, fields)
        check(all(row[k] == v for k, v in fields.items()), 'Fixture role update failed')

    def close(self):
        # Retry independently, even when a different account or operation fails.
        failed = []
        for kind, (uid, email, _) in self.users.items():
            auth = '/auth/v1/admin/users/' + uid
            members = '/rest/v1/memberships?user_id=eq.' + uid
            for task in ['ban', 'suspend', 'verify']:
                for attempt in range(3):
                    try:
                        if task == 'ban':
                            self.call('PUT', auth, {'ban_duration': '876000h',
                                                     'password': secrets.token_urlsafe(32) + 'a1!'})
                        elif task == 'suspend':
                            self.call('PATCH', members, {'status': 'suspended'})
                        else:
                            user = self.call('GET', auth)
                            rows = self.call('GET', members + '&select=status')
                            until = dt.datetime.fromisoformat(user['banned_until'].replace('Z', '+00:00'))
                            check(user['email'] == email and until > dt.datetime.now(dt.timezone.utc)
                                  and (uid not in self.provisioned or len(rows) == len(self.orgs))
                                  and all(row['status'] == 'suspended' for row in rows), 'Cleanup incomplete')
                        break
                    except Exception:
                        if attempt == 2:
                            failed.append(kind + ' ' + task)
                        else:
                            time.sleep(1)
        check(not failed, 'Cleanup needs review for ' + self.tag + ': ' + ', '.join(failed))



@contextmanager
def local_portal(kind):
    folder = ROOT / kind
    check((folder / '.next/BUILD_ID').is_file(), 'Build both portals first')
    # Student auth runs in server actions. Manager also signs in from the browser.
    paths = ['.next/server/chunks']
    if kind == 'manager':
        paths.append('.next/static/chunks')
    for path in paths:
        check(any(PROJECT.encode() in chunk.read_bytes() for chunk in
                  (folder / path).rglob('*.js')), 'Project B build required')
    check(not list(folder.glob('.env*local')), 'Review local environment overrides first')
    env = {k: os.environ[k] for k in ['PATH', 'HOME', 'NEXT_PUBLIC_SUPABASE_URL',
           'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY',
           'https_proxy', 'http_proxy', 'no_proxy', 'NODE_EXTRA_CA_CERTS'] if k in os.environ}
    env.update(NEXT_TELEMETRY_DISABLED='1', NODE_USE_ENV_PROXY='1')
    port = PORTS[kind]
    base = 'http://127.0.0.1:' + str(port)
    with Popen(['node', 'node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', str(port)],
               cwd=folder, env=env, stdout=DEVNULL, stderr=DEVNULL) as proc:
        try:
            time.sleep(2)
            check(proc.poll() is None, 'Could not start ' + kind)
            with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(base+'/login',timeout=15) as r:
                check(b'Welcome back' in r.read(), 'Unexpected login page')
            yield base
        finally:
            proc.terminate()


def verify_revocation(refresh):
    # Only this run's synthetic login and the public key. Never log the response.
    check(isinstance(refresh, str) and bool(refresh), 'Missing Manager session')
    req = urllib.request.Request(PROJECT + '/auth/v1/token?grant_type=refresh_token',
        method='POST', headers={'apikey':os.environ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
                                'Content-Type':'application/json'},
        data=json.dumps({'refresh_token':refresh}).encode())
    try:
        with urllib.request.build_opener(NoRedirect).open(req,timeout=20):
            raise RuntimeError('Manager session refreshed after logout')
    except urllib.error.HTTPError as exc:
        check(exc.code in (400,403) and json.loads(exc.read(4096)).get('error_code') in
              ('refresh_token_not_found','session_not_found'), 'Manager revocation unconfirmed')


def verify_presence(page, academy, expected):
    status=page.evaluate("""async academy=>(await fetch('/api/student/presence',{
        method:'POST',headers:{'Content-Type':'application/json','x-mentora-student-academy':academy},
        body:JSON.stringify({path:location.pathname})})).status""", academy)
    check(status==expected, 'Unexpected heartbeat status '+str(status))


def login(browser, base, kind, identity, org):
    context = browser.new_context(service_workers='block')
    context.set_default_timeout(30000)
    context.route('**/*', lambda r: r.continue_() if r.request.url.startswith(
        (base+'/', PROJECT+'/')) else r.abort())
    page = context.new_page()
    page.goto(base + '/login')
    page.locator('input[name=email]').fill(identity[1])
    page.locator('input[name=password]').fill(identity[2])
    refresh = None
    submit = page.locator('button[type=submit]').first
    if kind == 'manager':
        with page.expect_response(lambda r: r.url == PROJECT+'/auth/v1/token?grant_type=password'
                                  and r.request.method=='POST' and r.status==200) as signed_in:
            submit.click()
        refresh = signed_in.value.json().get('refresh_token')
    else:
        submit.click()
    if kind == 'parent':
        page.wait_for_url(base + '/family')
        page.get_by_role('heading', name='Family progress').wait_for()
        return page, None
    page.wait_for_url(base + '/choose-academy')
    select(page, base, kind, org)
    return page, refresh


def select(page, base, kind, org):
    page.locator('select[name=academy]').select_option(org)
    page.get_by_text('Continue to dashboard').click()
    page.wait_for_url(base + '/dashboard')
    page.locator('[data-' + kind + '-academy="' + org + '"]').wait_for()
    print(kind, 'academy selected')


def journey(browser, bases, fx):
    first, second = fx.orgs
    student, _ = login(browser, bases['student'], 'student', fx.users['student'], first)
    verify_presence(student,first,200)
    manager, refresh = login(browser, bases['manager'], 'manager', fx.users['manager'], first)

    def api(module, expected, body=None, academy=first):
        result = manager.evaluate("""async ([module,body,academy])=>{
          const r=await fetch('/api/manager/'+module,{headers:{'x-mentora-academy':academy,
            'Content-Type':'application/json'},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined});
          return [r.status,r.ok?await r.json():null];
        }""", [module, body, academy])
        check(result[0] == expected, module+' returned '+str(result[0]))
        return result[1]

    for kind in ['points', 'coins']:
        row, = api(kind, 200)['rows']
        check(row['student_id'] == fx.users['student'][0] and row['organisation_id'] == first,
              'Unexpected wallet owner')
        api('actions', 200, {'module': kind, 'id': row['id'], 'action': 'adjust',
                             'details': '7|Synthetic M2 '+kind})
    student.goto(bases['student'] + '/rewards')
    for kind in ['points','coins']:
        student.get_by_text('Synthetic M2 '+kind, exact=True).wait_for()
    other = student.context.new_page()
    other.goto(bases['student'] + '/choose-academy')
    select(other, bases['student'], 'student', second)
    verify_presence(other,second,200)
    verify_presence(student,first,403)
    print('Both academy heartbeats and stale heartbeat rejection passed')
    other.goto(bases['student'] + '/rewards')
    other.get_by_text('No transactions yet', exact=True).wait_for()
    check('Synthetic M2' not in other.locator('body').inner_text(), 'Mixed reward history')
    check(student.evaluate("""async org=>(await fetch('/api/student/settings',
        {headers:{'x-mentora-student-academy':org}})).status""",first)==403,'Stale tab accepted')
    print('Separate wallet histories and stale Student tab passed')
    for role, allowed, denied in [
        ('academic_admin','exams','invoices'), ('finance_admin','invoices','exams'),
        ('inventory_manager','products','resources'), ('content_manager','resources','products'),
        ('teacher','courses','invoices')]:
        fx.change('manager', role=role)
        api(allowed,200)
        api(denied,403)
        api('admins',403)
        print(role, 'allow and denial passed')
    fx.change('manager',status='suspended')
    api('dashboard',403)
    fx.change('manager',role='admin',status='active')
    api('dashboard',200)
    manager.goto(bases['manager']+'/choose-academy')
    select(manager,bases['manager'],'manager',second)
    api('dashboard',403)
    api('courses',200,academy=second)
    api('invoices',403,academy=second)
    print('Manager suspension, restoration and switching passed')
    logout(manager, other, refresh, bases)


def logout(manager, student, refresh, bases):
    for page, kind in [(manager,'manager'), (student,'student')]:
        page.locator('button:visible').filter(has_text='Log out').first.click()
        page.wait_for_url(bases[kind]+'/login')
        page.goto(bases[kind]+'/dashboard')
        page.wait_for_url('**/login*')
        if kind=='manager':
            verify_revocation(refresh)
            print('Supabase rejected Manager session renewal before fixture cleanup')
        print(kind, 'logout passed')


@contextmanager
def browser_environment():
    # Use a disposable NSS store for the managed Cloud proxy. Never disable TLS
    # verification or change the operator's normal browser trust settings.
    certificate = os.getenv('CODEX_PROXY_CERT')
    if not certificate:
        yield dict(os.environ)
        return
    with TemporaryDirectory(prefix='mentora-browser-') as home:
        for relative in ('.pki/nssdb', '.local/share/pki/nssdb'):
            folder = Path(home) / relative
            folder.mkdir(parents=True)
            store = 'sql:' + str(folder)
            run(['certutil', '-N', '--empty-password', '-d', store], check=True)
            run(['certutil', '-A', '-d', store, '-n', 'CloudProxy', '-t', 'C,,',
                 '-i', certificate], check=True)
        yield dict(os.environ, HOME=home)


def browser_preflight(browser, base):
    # Detect certificate, network or public-key problems before creating users.
    page = browser.new_page(service_workers='block')
    try:
        page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(
            (base+'/', PROJECT+'/')) else route.abort())
        page.goto(base+'/login')
        status = page.evaluate("""async ([url,key])=>(await fetch(url+'/auth/v1/settings',{
            headers:{apikey:key},redirect:'error',signal:AbortSignal.timeout(15000)})).status""",
            [PROJECT, os.environ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY']])
        check(status == 200, 'Project B browser Auth check failed')
    finally:
        page.close()


def main():
    check(os.getenv('NEXT_PUBLIC_SUPABASE_URL') == PROJECT and
          os.getenv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','').startswith('sb_publishable_')
          and os.getenv('NEXT_PUBLIC_MENTORA_DEMO') != '1', 'Project B public settings required')
    # Strip all admin bindings before launching any child process.
    bindings = [os.environ.pop(name, '') for name in (
        'MENTORA_PROJECT_B_ADMIN_KEY', 'mentora_m2_temporary', 'mentora_m3_temporary', 'mentora_m4_temporary')]
    keys = [value for value in bindings if value.strip()]
    check(len(keys) <= 1, 'Provide only one Project B admin binding')
    secret = keys[0] if keys else ''
    # A Cloud proxy can replace an opaque placeholder only at the Project B
    # destination. Verify admin authority with Auth, not a local key prefix.
    check(bool(secret.strip()), 'Temporary Project B secret unavailable')
    for name in ['SUPABASE_ACCESS_TOKEN','DEBUG','PWDEBUG','GH_TOKEN','GITHUB_TOKEN']:
        os.environ.pop(name,None)
    call = admin_api(secret)
    check(sys.argv[1:] in (['--check'], ['--run'], ['--m3'], ['--m4'], ['--recordings'], ['--notices'], ['--discussion'], ['--family']), 'Use --check, --run, --m3, --m4, --recordings, --notices, --discussion or --family')
    marker='preflight-'+secrets.token_hex(12)
    try:
        auth=call('GET','/auth/v1/admin/users?page=1&per_page=1&filter='+marker)
        check(isinstance(auth,dict) and isinstance(auth.get('users'),list), 'Unexpected Auth response')
        check(call('GET','/rest/v1/organisations?select=id&slug=eq.'+marker)==[],
              'Unexpected database response')
    except urllib.error.HTTPError as exc:
        # Never include a remote response body or credential in error output.
        reason = ''
        if exc.code == 401 and exc.fp is not None:
            try:
                result = json.loads(exc.read(4096))
                if isinstance(result, dict) and result.get('message') == 'Unregistered API key':
                    reason = ' (unregistered API key)'
            except (OSError, ValueError):
                pass
        raise RuntimeError('Project B preflight rejected with HTTP '+str(exc.code)+reason) from None
    print('Project B Auth admin and database preflight passed.',flush=True)
    if sys.argv[1:]==['--check']:
        return
    from playwright.sync_api import sync_playwright
    with ExitStack() as stack:
        bases={kind:stack.enter_context(local_portal(kind)) for kind in PORTS}
        pw=stack.enter_context(sync_playwright())
        env=stack.enter_context(browser_environment())
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',env=env)
        stack.callback(browser.close)
        browser_preflight(browser,bases['manager'])
        milestone = {'--run':'m2','--m3':'m3','--m4':'m4','--recordings':'m4','--notices':'m4','--discussion':'m4','--family':'m4'}[sys.argv[1]]
        fx=Fixtures(call, milestone)
        print('Synthetic run',fx.tag,flush=True)
        try:
            family = sys.argv[1]=='--family'
            fx.create(family=family or sys.argv[1]=="--notices")
            if family:
                from project_b_family import family_checks
                student, _ = login(browser, bases['student'], 'student', fx.users['student'], fx.orgs[0])
                manager, refresh = login(browser, bases['manager'], 'manager', fx.users['manager'], fx.orgs[0])
                parent, _ = login(browser, bases['student'], 'parent', fx.users['parent'], fx.orgs[0])
                family_checks(manager, student, parent, bases['student'], fx)
                logout(manager, student, refresh, bases)
            elif milestone in ('m3','m4'):
                if sys.argv[1]=='--discussion':
                    from project_b_discussion import discussion as run_checks
                elif sys.argv[1]=='--notices':
                    from project_b_notices import notices as run_checks
                elif sys.argv[1]=='--recordings':
                    from project_b_recordings import recordings as run_checks
                elif milestone=='m4':
                    from project_b_coursework import coursework as run_checks
                else:
                    from project_b_academics import academics as run_checks
                student, _ = login(browser, bases['student'], 'student', fx.users['student'], fx.orgs[0])
                manager, refresh = login(browser, bases['manager'], 'manager', fx.users['manager'], fx.orgs[0])
                if sys.argv[1]=='--notices':
                    parent, _ = login(browser, bases['student'], 'parent', fx.users['parent'], fx.orgs[0])
                    run_checks(manager, student, bases, fx, select, parent)
                else:
                    run_checks(manager, student, bases, fx, select)
                logout(manager, student, refresh, bases)
            else:
                journey(browser,bases,fx)
        finally:
            fx.close()
            if fx.users:
                print('Verified bans and suspension of all created synthetic memberships.')


if __name__=='__main__':
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(1))
    try:
        main()
    except Exception as exc:
        # Browser exceptions can include field input. Never print their messages.
        import traceback
        for frame in traceback.extract_tb(exc.__traceback__):
            if Path(frame.filename).name in ('project_b_sessions.py','project_b_academics.py','project_b_coursework.py','project_b_recordings.py','project_b_family.py','project_b_notices.py','project_b_discussion.py','project_b_accessibility.py'):
                print(Path(frame.filename).name, frame.name, frame.lineno)
        print('Stopped:',str(exc) if type(exc) is RuntimeError else type(exc).__name__)
        sys.exit(1)
