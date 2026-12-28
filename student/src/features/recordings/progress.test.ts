import {expect,it} from 'vitest';
import {progressLabel,resumePosition,summarizeProgress} from './progress';

it('keeps completion after rewind and resumes only an unfinished accessible lesson',()=>{
  const lessons=['done','old','new','fresh'].map(id=>({id}));
  const progress=new Map(['old','new','done','revoked'].map((id,i)=>[id,{
    recording_id:id,completed:id==='done',last_position_seconds:12,updated_at:`2026-12-0${i+1}T00:00:00Z`
  }]));
  expect(summarizeProgress(lessons,progress)).toEqual({completed:1,started:2,resume:lessons[2]});
  expect(progressLabel(progress.get('done'))).toBe('Completed');
  expect(progressLabel(progress.get('new'))).toBe('Resume at 0:12');
  expect(progressLabel()).toBe('Ready to watch');
});

it('allows rewatches and handles unknown duration without dropping valid bookmarks',()=>{
  expect(resumePosition(12,0)).toBe(12);
  expect(resumePosition(12,30)).toBe(12);
  for(const value of [30,31,-1,Infinity,NaN,1.5])expect(resumePosition(value,30)).toBe(0);
});
