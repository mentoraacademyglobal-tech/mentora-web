"""Project B family journey. Only use newly created identities via --family."""
from project_b_accessibility import scan
from datetime import datetime, timedelta, timezone
from uuid import UUID


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def verify_report(text, populated):
    for private in ('Private submission', 'Private exam answer', 'test-id-001', 'Unpublished task'):
        check(private not in text, 'Private content leaked')
    expected = ('Family physics', '1 of 1 recordings completed', 'Family practice',
                '8 / 10', 'Clear reasoning', 'Family quiz', '4 points')
    if populated:
        check(all(label in text for label in expected), 'Missing progress or feedback')
    else:
        check(not any(label in text for label in expected), 'Report crossed boundaries')


def family_checks(manager, student, parent, base, fx):
    org, other = fx.orgs
    learner, guardian = fx.users['student'][0], fx.users['parent'][0]
    family = base + '/family'
    parent.get_by_text('No verified learners yet', exact=True).wait_for()

    def api(page, path, body, status=200, method='POST'):
        header = 'x-mentora-academy' if page is manager else 'x-mentora-student-academy'
        code, data = page.evaluate("""async ([path,header,org,body,method])=>{
          const res=await fetch('/api/'+path,{method,redirect:'error',cache:'no-store',
            headers:{[header]:org,'Content-Type':'application/json'},body:JSON.stringify(body)});
          return [res.status,res.ok?await res.json().catch(()=>null):null];
        }""", [path,header,org,body,method])
        check(code==status, path.split('/')[1]+' returned '+str(code))
        return data

    def create(module, **fields):
        row = api(manager, 'manager/'+module, fields, 201)
        check(row['organisation_id']==org, 'Wrong fixture academy')
        return str(UUID(row['id']))

    course = create('courses',name='Family physics',subject_name='Physics',term='Batch A')
    enrol = api(manager,'manager/enrollments',dict(student_id=learner,class_id=course),201)
    enrollment = 'manager/enrollments/'+str(UUID(enrol['id']))
    now = datetime.now(timezone.utc).replace(microsecond=0)
    session = create('lessons',class_id=course,title='Family lesson',status='scheduled',
                     starts_at=now.isoformat(),ends_at=(now+timedelta(minutes=30)).isoformat())
    for mark in ('absent','late'):
        api(manager,'manager/attendance/register',dict(session=session,student=learner,mark=mark))
    recording = create('recordings',class_id=course,title='Family replay',duration_seconds=100,
                       youtube_video_id='test-id-001',status='published')
    api(student,'recordings/'+recording+'/progress',dict(seconds=95,completed=True),204)
    create('assessments',name='Unpublished task',course_id=course,status='draft',total_marks=10)
    task = create('assessments',name='Family practice',course_id=course,status='published',total_marks=10)
    version, = api(student,'student/coursework',dict(assignment=task,version=None,answer='Private submission'))['rows']
    api(manager,'manager/coursework',dict(action='mark',assignment=task,version=str(UUID(version['id'])),
                                          score=8,feedback='Clear reasoning'))
    # A new snapshot-backed exam supplements the legacy attempt.
    quiz, = fx.call('POST','/rest/v1/mm_exams',dict(organisation_id=org,course_id=course,
                       name='Motion quiz',status='published',total_marks=3,duration_minutes=30))
    quiz_id=str(UUID(quiz['id']))
    question, = fx.call('POST','/rest/v1/mm_exam_questions',dict(organisation_id=org,exam_id=quiz_id,
        prompt='Which unit measures speed?',question_type='mcq',marks=3,
        correct_answer={'options':['Metres','Metres per second'],'value':'Metres per second'}))
    begin='student/exams/'+quiz_id+'/begin'
    student.goto(base+'/assessments/'+quiz_id)
    start=student.get_by_role('button',name='Start exam',exact=True)
    start.focus()
    with student.expect_response(lambda r:r.url.endswith('/api/'+begin)) as response:
        student.keyboard.press('Enter')
    paper=response.value.json()
    check(response.value.ok and len(paper['questions'])==1 and
          set(paper['questions'][0])=={'id','type','options','marks','prompt'},'Unexpected paper fields')
    attempt=str(UUID(paper['attempt_id']))
    check(api(student,begin,{})['attempt_id']==attempt,'Attempt was not resumed')
    first_option=student.get_by_role('radio',name='Metres',exact=True)
    second_option=student.get_by_role('radio',name='Metres per second',exact=True)
    first_option.focus()
    student.keyboard.press('ArrowDown')
    check(second_option.is_checked(),'Keyboard choice failed')
    student.reload()
    second_option.wait_for()
    check(second_option.is_checked(),'Draft did not resume')
    scan(student,'exam')
    second_option.focus()
    student.keyboard.press('Tab')
    submit=student.get_by_role('button',name='Submit exam',exact=True)
    check(submit.evaluate('(b)=>b===document.activeElement'),'Submit focus order')
    student.once('dialog',lambda dialog:dialog.accept())
    student.keyboard.press('Enter')
    student.get_by_text('Exam submitted',exact=True).wait_for()
    student.get_by_text('3 / 3',exact=True).wait_for()
    duplicate=api(student,'student/exams/submit',dict(attempt_id=attempt,answers={question['id']:'Metres'}))
    check(duplicate==dict(score=3,total=3,submitted=True),'Final score changed on retry')
    api(student,begin,{},403)
    print('Keyboard exam, draft resume, answer key exclusion, final grade and retry passed',flush=True)
    # A legacy attempt without a grading snapshot must show earned points only.
    exam, = fx.call('POST','/rest/v1/mm_exams',dict(organisation_id=org,course_id=course,
                       name='Family quiz',status='published',total_marks=50,duration_minutes=30))
    fx.call('POST','/rest/v1/mm_exam_attempts',dict(organisation_id=org,student_id=learner,
            exam_id=str(UUID(exam['id'])),started_at=now.isoformat(),submitted_at=datetime.now(timezone.utc).isoformat(),
            answers={'fixture':'Private exam answer'},score=4))
    print('Manager and learner created isolated family progress data',flush=True)

    def link(academy, verified):
        row, = fx.call('POST','/rest/v1/guardianships',dict(organisation_id=academy,parent_id=guardian,
                                                           student_id=learner,verified=verified))
        return str(UUID(row['id']))

    first = link(org,False)
    url = family+'?link='+first

    def verify(value):
        row, = fx.call('PATCH','/rest/v1/guardianships?id=eq.'+first+'&organisation_id=eq.'+org+
                       '&parent_id=eq.'+guardian+'&student_id=eq.'+learner,dict(verified=value))
        check(row['verified'] is value, 'Guardian verification change failed')

    def denied():
        parent.goto(url)
        parent.wait_for_url(family)
        parent.get_by_role('heading',name='Family progress').wait_for()
        check(parent.locator('a[href="?link='+first+'"]').count()==0, 'Inactive link visible')
        verify_report(parent.locator('body').inner_text(),False)

    def report(populated):
        parent.get_by_role('heading',name='Exam results',exact=True).wait_for()
        verify_report(parent.locator('body').inner_text(),populated)
        if populated:
            parent.get_by_text('3 / 3',exact=True).wait_for()
            check('Metres per second' not in parent.locator('body').inner_text(),'Exam choice leaked')
            for label, count in [('late','1'),('absent','0')]:
                cell = parent.locator('dt').filter(has_text=label).locator('xpath=../dd')
                check(cell.inner_text()==count, 'Incorrect corrected attendance')

    denied()
    verify(True)
    parent.goto(family)
    parent.locator('a[href="?link='+first+'"]').click()
    report(True)
    scan(parent,'family')
    student.goto(url)
    student.wait_for_url(base+'/dashboard')
    student.locator('[data-student-academy="'+org+'"]').wait_for()
    check(student.get_by_role('heading',name='Family progress').count()==0,
          'Student reached guardian report')
    print('Verified parent, private fields, corrected marks and student denial passed',flush=True)

    second = link(other, True)
    parent.goto(family)
    parent.locator('a[href="?link='+second+'"]').click()
    report(False)
    api(manager,enrollment,dict(status='paused'),200,'PATCH')
    parent.goto(url)
    report(False)
    api(manager,enrollment,dict(status='active'),200,'PATCH')
    for kind in ['student','parent']:
        fx.change(kind,status='suspended')
        denied()
        fx.change(kind,status='active')
        parent.goto(url)
        report(True)
    verify(False)
    denied()
    parent.get_by_role('button',name='Log out',exact=True).click()
    parent.wait_for_url('**/login*')
    parent.goto(url)
    parent.wait_for_url('**/login*')
    print('Independent academy links, pause, suspensions, revoked link and parent logout passed',flush=True)
