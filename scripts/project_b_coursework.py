"""Project B M4 journey. Only use newly provisioned fixtures via project_b_sessions.py --m4."""
from project_b_accessibility import scan
from uuid import UUID


def check(ok, label):
    if not ok:
        raise RuntimeError(label)


def verify_history(rows, first_id, latest_id):
    check(len(rows) == 2 and first_id != latest_id, 'Expected two distinct versions')
    check(rows[0].get('revision_feedback') == 'Include units', 'Lost revision request on final review')
    for row, expected in zip(rows, [
        (latest_id, 2, 'Second answer', 'marked', 8, 'Strong reasoning'),
        (first_id, 1, 'First answer', 'returned', None, 'Show your steps'),
    ]):
        check(tuple(row[k] for k in ('id','revision','answer','state','score','feedback')) == expected,
              'Incorrect version, final score or feedback')


def coursework(manager, student, bases, fx, select):
    first, second = fx.orgs
    learner = fx.users['student'][0]

    def api(page, path, expected=200, body=None, method=None, academy=first):
        portal = 'student' if page is student else 'manager'
        code, data = page.evaluate("""async ([portal,path,body,method,academy])=>{
          const header=portal==='student'?'x-mentora-student-academy':'x-mentora-academy';
          const res=await fetch('/api/'+portal+'/'+path,{method,redirect:'error',cache:'no-store',
            headers:{[header]:academy,'Content-Type':'application/json'},
            body:body?JSON.stringify(body):undefined});
          return [res.status,res.ok?await res.json():null];
        }""", [portal, path, body, method or ('POST' if body else 'GET'), academy])
        check(code == expected, portal+' '+path.split('?')[0]+' returned '+str(code))
        return data

    course = api(manager, 'courses', 201, dict(name='M4 Physics', subject_name='Physics', term='Batch A'))
    check(course['organisation_id'] == first, 'Unexpected academy')
    course_id = str(UUID(course['id']))
    enrolled = api(manager, 'enrollments', 201, dict(student_id=learner, class_id=course_id))
    enrolment = 'enrollments/'+str(UUID(enrolled['id']))
    title = 'M4 practice'
    item = api(manager, 'assessments', 201, dict(name=title, course_id=course_id, status='draft',
                                               description='Explain your reasoning.', total_marks=10))
    check(item['organisation_id'] == first and item['course_id'] == course_id, 'Wrong assignment scope')
    assignment = str(UUID(item['id']))
    query = 'coursework?assignment='+assignment
    api(student, query, 403)
    api(manager, 'assessments/'+assignment, 200, {'status':'published'}, 'PATCH')
    check(api(student, query)['rows'] == [], 'Unexpected prior work')

    student.goto(bases['student']+'/assessments')
    card = student.locator('#coursework article').filter(has_text=title)
    card.get_by_text('My work and feedback', exact=True).click()
    card.locator('textarea').wait_for()
    scan(student,'coursework')
    card.locator('textarea').fill('First answer')
    card.get_by_text('Submit answer', exact=True).click()
    card.get_by_text('Version 1 submitted.', exact=True).wait_for()
    retry = dict(assignment=assignment, version=None, answer='First answer')
    original, = api(student, 'coursework', 200, retry)['rows']
    first_id = str(UUID(original['id']))
    check(original['revision'] == 1 and original['state'] == 'submitted', 'Retry changed submission')
    api(manager, enrolment, 200, {'status':'paused'}, 'PATCH')
    api(student, query, 403)
    api(manager, enrolment, 200, {'status':'active'}, 'PATCH')
    print('Draft denial, publication, submission retry and pause passed', flush=True)

    fx.change('manager', role='finance_admin')
    api(manager, query, 403)
    fx.change('manager', role='teacher')
    api(manager, query, 403)
    fx.call('POST','/rest/v1/class_teachers',dict(organisation_id=first, class_id=course_id,
                                                 teacher_id=fx.users['manager'][0]))
    row, = api(manager, query)['rows']
    check(row['student_id'] == learner and row['id'] == first_id, 'Wrong marking queue')
    manager.goto(bases['manager']+'/assessments')
    manager.get_by_role('link', name='Mark work', exact=True).click()
    manager.wait_for_url(bases['manager']+'/marking/'+assignment)
    review = manager.locator('article').filter(has_text='First answer')
    review.locator('textarea').wait_for()
    scan(manager,'marking')
    review.locator('textarea').fill('Show your steps')
    review.get_by_text('Return for revision').click()
    review.get_by_text('Revision requested').wait_for()

    card.get_by_text('Reload latest').click()
    card.get_by_text('Show your steps', exact=False).first.wait_for()
    card.locator('textarea').fill('Second answer')
    card.get_by_text('Resubmit answer', exact=True).click()
    card.get_by_text('Version 2 submitted.', exact=True).wait_for()
    revised, older = api(student, query)['rows']
    latest_id = str(UUID(revised['id']))
    check(older['id'] == first_id and revised['revision'] == 2, 'Lost revision')
    api(student, 'coursework', 409, dict(assignment=assignment,version=first_id,answer='Stale'))
    mark = dict(assignment=assignment,version=latest_id,action='mark',score=8,feedback='Strong reasoning')
    api(manager, 'coursework', 409, dict(mark,version=first_id))
    api(manager, 'coursework', 400, dict(mark,score=11))
    print('Teacher scope, return, resubmission, stale edits and mark bounds passed', flush=True)

    manager.get_by_text('Reload submissions').click()
    review = manager.locator('article').filter(has_text='Second answer')
    # Finalizing a returned version without another submission must preserve its request.
    review.locator('textarea').fill('Include units')
    review.get_by_text('Return for revision').click()
    review.get_by_text('Revision requested').wait_for()
    review.locator('textarea').fill(mark['feedback'])
    review.locator('input[type=number]').fill('8')
    def confirm(dialog):
        if dialog.type == 'confirm' and dialog.message.startswith('Publish the final review?'):
            dialog.accept()
        else:
            dialog.dismiss()
    manager.once('dialog', confirm)
    review.get_by_text('Publish final review').click()
    review.get_by_text('Final review published', exact=False).first.wait_for()
    review.get_by_text('Earlier revision request · Include units').wait_for()
    check(api(manager, 'coursework', 200, mark)['saved'], 'Review retry failed')
    api(student, 'coursework', 409, dict(assignment=assignment,version=latest_id,answer='After marking'))
    verify_history(api(student, query)['rows'],first_id,latest_id)
    student.goto(bases['student']+'/classes/'+course_id)
    card.get_by_text('My work and feedback', exact=True).click()
    card.get_by_text('Score 8 / 10').wait_for()
    check(card.locator('textarea').count()==0 and all(text in card.inner_text() for text in
          ['Show your steps','Earlier revision request','Include units','Strong reasoning','This mark is final.']), 'Incomplete learner feedback')
    events = fx.call('GET', '/rest/v1/mm_audit_logs?select=action&organisation_id=eq.'+first+
                     '&entity_id=in.('+first_id+','+latest_id+')')
    check(sorted(row['action'] for row in events) ==
          ['coursework_marked','coursework_returned','coursework_returned','coursework_submitted','coursework_submitted'],
          'Unexpected coursework audit trail')
    fx.change('manager', status='suspended')
    api(manager, query, 403)
    fx.change('manager', status='active')
    for page, kind in [(student,'student'),(manager,'manager')]:
        page.goto(bases[kind]+'/choose-academy')
        select(page, bases[kind], kind, second)
        api(page, query, 403)
        api(page, query, 403, academy=second)
    print('Final review, all three feedback messages, audit, suspension and academy isolation passed', flush=True)
