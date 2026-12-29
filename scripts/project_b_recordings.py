"""Authenticated Project B recording checks. Only the external video player is simulated."""
from project_b_accessibility import scan
from uuid import UUID

SOURCE = 'test-id-001'


def check(value, label):
    if not value:
        raise RuntimeError(label)


def verify_activity(events):
    actions = sorted(e['action'] for e in events)
    check(actions == ['recording_completed'] + ['recording_view'] * 3,
          'Unexpected completion or playback audit count')


# No external video, cookies or provider requests. The real portal handles all API calls.
PLAYER = """
window.YT = {Player:class {
  constructor(holder,options) {
    if(options.videoId!=='test-id-001') throw Error('Unexpected synthetic source');
    this.events=options.events;
    this.time=options.playerVars.start;
    this.frame=document.createElement('iframe');
    holder.appendChild(this.frame);
    window.lessonFixture=this;
    setTimeout(()=>this.events.onReady({target:this}),0);
  }
  getIframe(){return this.frame}
  getDuration(){return 100}
  getCurrentTime(){return this.time}
  getPlayerState(){return 2}
  seekTo(t){this.time=t}
  playVideo(){this.events.onStateChange({data:1,target:this})}
  pauseVideo(){this.events.onStateChange({data:2,target:this})}
  destroy(){this.frame.remove()}
}};
"""


def recordings(manager, student, bases, fx, select):
    org, other = fx.orgs
    learner = fx.users['student'][0]

    def request(page, path, expected, payload=None, method=None, academy=org):
        header = 'x-mentora-student-academy' if page is student else 'x-mentora-academy'
        status, data, cache = page.evaluate("""async ([path,header,academy,method,payload])=>{
            const res=await fetch('/api/'+path,{method,cache:'no-store',redirect:'error',
              headers:{[header]:academy,'Content-Type':'application/json'},
              body:payload?JSON.stringify(payload):undefined});
            return [res.status,await res.json().catch(()=>null),res.headers.get('cache-control')];
        }""", [path,header,academy,method or ('POST' if payload else 'GET'),payload])
        check(status == expected, path.split('/')[1]+' returned '+str(status))
        if path.endswith('/playback'):
            check('no-store' in (cache or ''), 'Playback cache policy missing')
            if expected == 403:
                check(isinstance(data,dict) and 'video_id' not in data, 'Denied playback exposed source')
        return data

    course = request(manager,'manager/courses',201,dict(name='M4 replay',subject_name='Physics',term='Batch B'))
    check(course['organisation_id']==org, 'Wrong course scope')
    course_id = str(UUID(course['id']))
    row = request(manager,'manager/enrollments',201,dict(student_id=learner,class_id=course_id))
    enrollment = 'manager/enrollments/'+str(UUID(row['id']))
    title = 'M4 synthetic lesson'
    lesson = request(manager,'manager/recordings',201,dict(title=title,class_id=course_id,
                     youtube_video_id=SOURCE,status='draft',duration_seconds=100))
    check(lesson['organisation_id']==org and lesson['class_id']==course_id, 'Wrong recording scope')
    video = str(UUID(lesson['id']))
    playback = 'recordings/'+video+'/playback'
    progress = 'recordings/'+video+'/progress'
    watch = '/classes/'+course_id+'/recordings/'+video

    def deny(academy=org):
        request(student,playback,403,academy=academy)
        request(student,progress,403,dict(seconds=55,completed=True),academy=academy)

    def resume(seconds):
        value = request(student,playback,200)
        check(value == {'video_id':SOURCE,'resume_at':seconds}, 'Wrong source or bookmark')

    deny()
    request(manager,'manager/recordings/'+video,200,dict(status='published'),'PATCH')
    request(student,progress,400,dict(seconds=-1))
    request(student,progress,204,dict(seconds=12,completed=False))
    student.add_init_script(PLAYER)
    student.goto(bases['student']+'/recordings')
    student.locator('a[href="'+watch+'"]').filter(has_text='CONTINUE WATCHING').get_by_text('Resume at 0:12').wait_for()
    scan(student,'library')
    student.goto(bases['student']+watch)
    student.get_by_role('button',name='Resume at 0:12').wait_for()
    scan(student,'player')
    seek=student.get_by_role('slider',name='Seek')
    seek.press('ArrowRight')
    student.wait_for_function('window.lessonFixture.time===17',timeout=5000)
    seek.press('ArrowLeft')
    student.wait_for_function('window.lessonFixture.time===12',timeout=5000)
    print('Keyboard recording seek passed',flush=True)
    with student.expect_response(lambda r:r.url==bases['student']+'/api/'+progress) as saved:
        student.evaluate('lessonFixture.playVideo();lessonFixture.seekTo(95);lessonFixture.pauseVideo()')
    check(saved.value.status==204, 'Player completion failed')
    request(student,progress,204,dict(seconds=95,completed=True))
    request(student,progress,204,dict(seconds=15,completed=False))
    resume(15)
    student.goto(bases['student']+'/recordings')
    student.locator('a[href="'+watch+'"]').get_by_text('Completed',exact=True).wait_for()
    print('Draft denial, publication, resume, completion retry and rewind passed',flush=True)

    request(manager,enrollment,200,dict(status='paused'),'PATCH')
    deny()
    old = '2000-01-01T00:00:00Z'
    grant, = fx.call('POST','/rest/v1/mm_recording_entitlements',
                     dict(student_id=learner,recording_id=video,organisation_id=org,expires_at=old))
    scope = ('/rest/v1/mm_recording_entitlements?id=eq.'+str(UUID(grant['id']))+
             '&organisation_id=eq.'+org+'&student_id=eq.'+learner+'&recording_id=eq.'+video)
    deny()
    fx.call('PATCH',scope,{'expires_at':None})
    resume(15)
    request(student,progress,204,dict(seconds=22,completed=False))
    fx.call('PATCH',scope,{'revoked_at':old})
    deny()
    request(manager,enrollment,200,dict(status='active'),'PATCH')
    student.goto(bases['student']+'/choose-academy')
    select(student,bases['student'],'student',other)
    deny()
    deny(other)
    scope = '&organisation_id=eq.'+org+'&student_id=eq.'+learner
    events = fx.call('GET','/rest/v1/mm_student_activity?select=action&resource_type=eq.recording&resource_id=eq.'+video+scope)
    verify_activity(events)
    saved, = fx.call('GET','/rest/v1/recording_progress?select=completed,completed_at,last_position_seconds'
                     '&recording_id=eq.'+video+'&user_id=eq.'+learner+'&organisation_id=eq.'+org)
    check(saved['completed'] is True and saved['completed_at'] and saved['last_position_seconds']==22,
          'Wrong final bookmark or completion')
    print('Enrolment, expiry, pass, revocation, academy isolation and audit passed',flush=True)
