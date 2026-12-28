"""M3 browser checks. Only invoked by project_b_sessions.py --m3 after preflight."""
import datetime as dt
import uuid


def check(ok, label):
    if not ok:
        raise RuntimeError(label)


def validate_report(data, student, course):
    check(data['totals'] == dict(groups=1, present=0, late=1, absent=0, excused=0),
          'Incorrect corrected totals')
    row, = data['rows']
    check(row['student_id'] == student and row['class_id'] == course and
          len(row['history']) == 1 and row['history'][0]['mark'] == 'late',
          'Incorrect corrected history or scope')


def academics(manager, student, bases, fx, select):
    first, second = fx.orgs
    learner = fx.users['student'][0]

    def api(path, status=200, body=None, method=None, academy=first):
        code, data = manager.evaluate("""async ([path,body,method,academy])=>{
          const res=await fetch('/api/manager/'+path,{method,
            headers:{'x-mentora-academy':academy,'Content-Type':'application/json'},
            body:body?JSON.stringify(body):undefined,redirect:'error'});
          return [res.status,res.ok?await res.json():null];
        }""", [path, body, method or ('POST' if body else 'GET'), academy])
        check(code == status, path.split('?')[0]+' returned '+str(code))
        return data

    course = api('courses', 201, dict(name='M3 Physics', subject_name='Physics', term='Batch A'))
    check(course['term'] == 'Batch A' and course['organisation_id'] == first, 'Invalid class scope')
    course_id = str(uuid.UUID(course['id']))
    enrol = dict(student_id=learner, class_id=course_id)
    workspace = 'student-workspace/'+learner
    picker = workspace+'?picker=classes&page=1&search=Batch%20A'
    check(api(picker) == {'rows':[dict(id=course_id,name='M3 Physics',term='Batch A')], 'more':False},
          'Class search failed')
    enrolled = api('enrollments', 201, enrol)
    check(api(picker)['rows'] == [], 'Existing class offered for duplicate enrolment')
    entry, = api(workspace)['enrolments']
    check(entry['class_name']=='M3 Physics' and entry['available'], 'Class label unavailable')
    edit = 'enrollments/'+str(uuid.UUID(enrolled['id']))
    api('enrollments', 409, enrol)
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    day = now.date().isoformat()
    lesson = dict(title='M3 live lesson', class_id=course_id, starts_at=now.isoformat(),
                  ends_at=(now+dt.timedelta(minutes=30)).isoformat(), status='scheduled')
    # Two independent HTTP requests must yield exactly one successful booking.
    bookings = manager.evaluate("""async ([org,lesson])=>Promise.all([1,2].map(async ()=>{
      const res=await fetch('/api/manager/lessons',{method:'POST',redirect:'error',
        headers:{'x-mentora-academy':org,'Content-Type':'application/json'},body:JSON.stringify(lesson)});
      return [res.status,res.ok?(await res.json()).id:null];
    }))""", [first, lesson])
    check(sorted(code for code, _ in bookings) == [201, 409], 'Unexpected simultaneous booking results')
    session = str(uuid.UUID(next(key for code, key in bookings if code == 201)))
    lessons = api('lessons')['rows']
    check(len(lessons) == 1 and lessons[0]['id'] == session, 'Duplicate booking persisted')
    print('Class, duplicate enrolment denial and parallel booking checks passed', flush=True)

    def schedule(visible):
        student.goto(bases['student']+'/schedule')
        student.get_by_role('heading', name='My Schedule', exact=True).wait_for()
        if visible:
            student.get_by_text(lesson['title'], exact=True).first.wait_for()
        else:
            student.get_by_text('Nothing on your timetable yet', exact=True).wait_for()
            check(lesson['title'] not in student.locator('body').inner_text(), 'Unexpected lesson access')

    schedule(True)
    register = 'attendance/register'
    roster = register+'?session='+session
    report = 'attendance/report?from='+day+'&to='+day
    row, = api(roster)
    check(row['student_id'] == learner and row['mark'] is None, 'Incorrect initial attendance')
    for mark in ['absent', 'absent', 'late']:
        row, = api(register, 200, dict(session=session, student=learner, mark=mark))
        check(row['student_id'] == learner and row['mark'] == mark, 'Attendance update failed')
    validate_report(api(report), learner, course_id)
    api('lessons/'+session, 409, {'status':'cancelled'}, 'PATCH')
    api(edit, 200, {'status':'paused'}, 'PATCH')
    api('enrollments', 409, enrol)
    check(api(picker)['rows'] == [], 'Paused class offered for duplicate enrolment')
    print('Batch search, class label and enrolment exclusions passed',flush=True)
    schedule(False)
    check(api(roster) == [], 'Paused learner on roster')
    api(register, 403, dict(session=session, student=learner, mark='present'))
    validate_report(api(report), learner, course_id)
    api(edit, 200, {'status':'active'}, 'PATCH')
    schedule(True)
    print('Student timetable, pause, reactivation, corrections and history passed', flush=True)

    fx.change('manager', role='finance_admin')
    api(report, 403)
    fx.change('manager', role='teacher')
    api(roster, 403)
    check(api(report)['totals']['groups'] == 0, 'Unassigned teacher saw marks')
    fx.call('POST','/rest/v1/class_teachers',dict(organisation_id=first, class_id=course_id,
                                                 teacher_id=fx.users['manager'][0]))
    validate_report(api(report), learner, course_id)
    manager.goto(bases['manager']+'/attendance')
    manager.get_by_role('button', name='Attendance report').click()
    manager.get_by_role('button', name='Run report').click()
    manager.locator('summary').filter(has_text='Batch A').click()
    manager.locator('details li').filter(has_text=lesson['title']).filter(has_text='late').wait_for()
    fx.change('manager', status='suspended')
    api(report, 403)
    fx.change('manager', status='active')
    manager.goto(bases['manager']+'/choose-academy')
    select(manager,bases['manager'],'manager',second)
    api(report,403)
    check(api(report,academy=second)['totals']['groups'] == 0, 'Cross-academy report')
    student.goto(bases['student']+'/choose-academy')
    select(student,bases['student'],'student',second)
    schedule(False)
    print('Teacher assignment, suspension, report UI and academy isolation passed', flush=True)
