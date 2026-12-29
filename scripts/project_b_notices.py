"""Only run through project_b_sessions.py --notices with new Project B fixtures."""
from project_b_accessibility import scan
from uuid import UUID


def notices(manager, student, bases, fx, select, parent):
    first, other = fx.orgs

    def api(path, body, status=201, method='POST'):
        code, data = manager.evaluate("""async ([path,body,method,academy])=>{
          const res=await fetch('/api/manager/'+path,{method,redirect:'error',
            headers:{'x-mentora-academy':academy,'Content-Type':'application/json'},body:JSON.stringify(body)});
          return [res.status,res.ok?await res.json():null];
        }""",[path,body,method,first])
        if code != status:
            raise RuntimeError(path.split('/')[0]+' returned '+str(code))
        if status==201:
            return str(UUID(data['id']))

    course = api('courses', dict(name='Notices',subject_name='Physics',term='A'))
    enrollment = api('enrollments',dict(student_id=fx.users['student'][0],class_id=course))

    def publish(name,**fields):
        return api('messages',dict(dict(name=name,description='Synthetic update',audience='students',
                                        status='published'),**fields))

    publish('Academy bulletin',audience='all')
    item=publish('Class bulletin',class_id=course)
    publish('Parent bulletin',audience='parents',class_id=course)
    publish('Draft bulletin',status='draft')
    publish('Staff bulletin',audience='teachers')
    publish('Future bulletin',publish_at='2099-01-01T00:00:00Z')
    publish('Expired bulletin',expires_at='2000-01-01T00:00:00Z')

    def visible(expected):
        student.goto(bases['student']+'/messages')
        student.get_by_text(expected[0] if expected else 'No announcements yet',exact=True).first.wait_for()
        for name in ['Academy','Class','Draft','Staff','Future','Expired','Parent']:
            title=name+' bulletin'
            if bool(student.get_by_text(title,exact=True).count())!=(title in expected):
                raise RuntimeError('Wrong audience or publication window for '+name)

    visible(['Academy bulletin','Class bulletin'])
    api('enrollments/'+enrollment,dict(status='paused'),200,'PATCH')
    visible(['Academy bulletin'])
    api('enrollments/'+enrollment,dict(status='active'),200,'PATCH')
    api('messages/'+item,dict(status='archived'),200,'PATCH')
    visible(['Academy bulletin'])
    print('Publication windows, draft, staff, archive and class scope passed',flush=True)
    row, = fx.call('POST','/rest/v1/guardianships',dict(organisation_id=first,
        parent_id=fx.users['parent'][0],student_id=fx.users['student'][0],verified=True))
    link=str(UUID(row['id']))
    parent.goto(bases['student']+'/family?link='+link)
    parent.get_by_text('Parent bulletin',exact=True).wait_for()
    manager.goto(bases['manager']+'/inbox')

    def inbox(page):
        return page.get_by_role('region',name='Academy inbox')

    def updates(page, count):
        panel=inbox(page).get_by_role('region',name='Notifications')
        panel.get_by_text('Notifications · '+str(count)+' unread',exact=True).wait_for()
        return panel

    updates(parent,2).locator('article').filter(has_text='Parent bulletin').get_by_role('button').click()
    updates(parent,1)
    parent.reload()
    updates(parent,1)
    updates(student,1)
    updates(manager,1)
    print('Guardian read persistence and independent staff and student notifications passed',flush=True)

    def send(page, text, reply=False):
        panel=inbox(page)
        if reply:
            panel.get_by_role('button',name='Reply',exact=True).first.click()
        else:
            panel.locator('select').select_option(index=1)
        panel.locator('textarea').fill(text)
        panel.get_by_role('button',name='Send message').click()
        # The textarea can match the draft before the server commits the send.
        panel.locator('article').get_by_text(text,exact=True).wait_for()

    def refresh(page, expected):
        panel=inbox(page)
        panel.get_by_role('button',name='Refresh',exact=True).click()
        panel.locator('button:enabled').filter(has_text='Refresh').wait_for()
        if panel.get_by_role('alert').count():
            raise RuntimeError('Inbox refresh failed')
        panel.locator('article').get_by_text(expected,exact=True).wait_for()

    send(student,'Student question')
    refresh(manager,'Student question')
    scan(manager,'manager-inbox')
    scan(student,'student-inbox')
    inbox(manager).get_by_role('button',name='Mark as read').click()
    inbox(manager).get_by_text('Private messages · 0 unread').wait_for()
    send(manager,'Student reply',True)
    refresh(student,'Student reply')
    send(parent,'Parent question')
    refresh(manager,'Parent question')
    send(manager,'Parent reply',True)
    refresh(parent,'Parent reply')
    refresh(student,'Student reply')
    for page,forbidden in [(parent,'Student question'),(student,'Parent question')]:
        if inbox(page).get_by_text(forbidden,exact=True).count():
            raise RuntimeError('Private messages leaked')
    parent.get_by_role('button',name='Log out',exact=True).click()
    parent.wait_for_url('**/login*')
    print('Student and parent private replies, isolation, read receipt and parent logout passed',flush=True)
    student.goto(bases['student']+'/choose-academy')
    select(student,bases['student'],'student',other)
    visible([])
    if inbox(student).get_by_text('Student reply',exact=True).count():
        raise RuntimeError('Cross-academy inbox access')
    fx.change('manager',role='teacher')
    manager.reload()
    inbox(manager).get_by_text('Staff bulletin',exact=True).wait_for()
    updates(manager,2).get_by_text('Announcement · Staff bulletin',exact=True).wait_for()
    if inbox(manager).get_by_text('Parent question',exact=True).count():
        raise RuntimeError('Staff role change retained admin messages')
    api('messages',dict(name='Denied',audience='students',status='draft'),403)
    print('Academy isolation and unauthorized publication denial passed',flush=True)
