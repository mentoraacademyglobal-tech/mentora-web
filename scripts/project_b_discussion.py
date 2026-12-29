"""Live Project B discussion tests on newly provisioned accounts only."""
from project_b_accessibility import scan, keyboard_dialog, navigation
from uuid import UUID


def discussion(manager, student, bases, fx, select):
    org, other = fx.orgs

    def api(page, path, body, expected=200, academy=org):
        portal = 'manager' if page is manager else 'student'
        header = 'x-mentora-academy' if page is manager else 'x-mentora-student-academy'
        code, result = page.evaluate("""async ([url,header,academy,body])=>{
          const res=await fetch(url,{method:'POST',redirect:'error',headers:{[header]:academy,
            'Content-Type':'application/json'},body:JSON.stringify(body)});
          return [res.status,res.ok?await res.json():null];
        }""", ['/api/'+portal+'/'+path,header,academy,body])
        if code != expected:
            raise RuntimeError(portal+' '+path.split('/')[0]+' returned '+str(code)+' expected '+str(expected))
        return result

    def create(module, **fields):
        return str(UUID(api(manager,module,fields,201)['id']))

    def button(page, title):
        return page.get_by_role('button',name=title,exact=True)

    def ensure(condition):
        if not condition:
            raise RuntimeError('Discussion assertion failed')

    course=create('courses',name='Motion',subject_name='Physics',term='A')
    create('enrollments',student_id=fx.users['student'][0],class_id=course)
    notice=create('messages',name='Lab update',audience='students',status='published',class_id=course)
    student.goto(bases['student']+'/forum')
    navigation(student)
    keyboard_dialog(student,button(student,'Start Discussion'))
    button(student,'Start Discussion').click()
    student.locator('#discussion-title').wait_for()
    scan(student,'new-topic')
    student.locator('#discussion-title').fill('Motion question')
    student.locator('#discussion-class').select_option(course)
    student.locator('#discussion-details').fill('How do we measure speed?')
    with student.expect_response(lambda r:r.url.endswith('/api/student/forum/threads') and r.request.method=='POST') as created:
        student.locator('button[type=submit]').filter(has_text='Start Discussion').click()
    ensure(created.value.ok)
    topic=str(UUID(created.value.json()['thread']['id']))
    url=bases['student']+'/forum/'+topic
    student.wait_for_url(url)
    student.get_by_text('How do we measure speed?',exact=True).wait_for()
    student.get_by_placeholder('Type your question, answer or observation here...').fill('Example from class')
    button(student,'Post Reply').click()
    student.get_by_text('Example from class',exact=True).wait_for()
    scan(student,'thread')
    student.get_by_text('Report reply',exact=True).click()
    student.locator('details[open] textarea').fill('Review example')
    button(student,'Send report').click()
    student.get_by_text('Report sent for review.',exact=True).wait_for()
    ensure(api(student,'updates',{})['count']==1)
    api(student,'updates',{},403,other)
    fx.change('manager',role='teacher')
    review=dict(action='review',thread=topic,page=0)
    api(manager,'discussion',review,403)
    fx.call('POST','/rest/v1/class_teachers',dict(organisation_id=org,class_id=course,teacher_id=fx.users['manager'][0]))
    ensure(api(manager,'discussion',review)['rows'][0]['report']=='Review example')
    print('Student creation, reporting and assigned teacher scope passed',flush=True)

    manager.goto(bases['manager']+'/forum')
    button(manager,'Review topic').wait_for()
    navigation(manager,True)
    button(manager,'Review topic').click()
    manager.get_by_text('Example from class',exact=True).wait_for()
    scan(manager,'moderation')
    article=manager.locator('article').filter(has_text='Example from class')
    article.get_by_label('Moderation reason').fill('Needs correction')
    button(article,'Hide reply').click()
    button(article,'Restore reply').wait_for()
    student.reload()
    student.get_by_text('How do we measure speed?',exact=True).wait_for()
    ensure(not student.get_by_text('Example from class',exact=True).count())
    article.get_by_label('Moderation reason').fill('Reviewed example')
    button(article,'Restore reply').click()
    button(article,'Hide reply').wait_for()
    manager.get_by_label('Reply to discussion').fill('Divide distance by time')
    button(manager,'Publish reply').click()
    manager.get_by_text('Divide distance by time',exact=True).wait_for()
    reply=next(row for row in api(manager,'discussion',review)['rows'] if row['content']=='Divide distance by time')
    ensure(reply['author_role']=='teacher')
    updates=api(student,'updates',{})
    ensure({row['id'] for row in updates['items']}=={notice,reply['id']})
    for action,count in [('hide',1),('restore',2)]:
        api(manager,'discussion',dict(action=action,thread=topic,post=reply['id'],text='Check visibility'))
        ensure(api(student,'updates',{})['count']==count)
    print('Hide, restore, teacher attribution and notification visibility passed',flush=True)

    manager.get_by_label('Moderation reason').first.fill('Question answered')
    button(manager,'Close topic').click()
    button(manager,'Reopen topic').wait_for()
    student.reload()
    student.get_by_text('This discussion topic is closed to new replies.',exact=True).wait_for()
    student.get_by_text('Divide distance by time',exact=True).wait_for()
    api(student,'forum/'+topic+'/reply',dict(content='Blocked reply'),403)
    manager.get_by_label('Moderation reason').first.fill('Further questions')
    button(manager,'Reopen topic').click()
    button(manager,'Close topic').wait_for()
    student.goto(bases['student']+'/messages')
    panel=student.get_by_role('region',name='Notifications')
    panel.get_by_text('Notifications · 2 unread',exact=True).wait_for()
    for count in [1,0]:
        button(panel,'Mark notification as read').first.click()
        panel.get_by_text('Notifications · '+str(count)+' unread',exact=True).wait_for()
    student.reload()
    panel.get_by_text('Notifications · 0 unread',exact=True).wait_for()
    student.goto(bases['student']+'/choose-academy')
    select(student,bases['student'],'student',other)
    ensure(api(student,'updates',{},200,other)['count']==0)
    api(student,'updates',dict(item=notice),403,other)
    api(student,'forum/'+topic+'/reply',dict(content='Wrong academy'),403,other)
    print('Closed topic, reopening, persistent read state and academy isolation passed',flush=True)
