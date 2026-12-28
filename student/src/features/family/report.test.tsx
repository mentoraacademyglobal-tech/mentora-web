import {expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {parseFamily,points} from './report';
import FamilyReport from './FamilyReport';

const id='11111111-1111-4111-8111-111111111111';
const links=[{id,academy:'First',name:'Learner'}];
const report={
  classes:[{name:'Physics',term:null,late:1,absent:0,present:2,excused:0,completed:1,available:3}],
  work:[{name:'Forces',state:'marked',feedback:'<script>test</script>',answer:'private',score:0,total:10,due_at:null,course:'Physics'}],
  exams:[{name:'Test',course:null,submitted_at:'2026-12-25T00:00:00Z',score:4,total:5,answers:'private'}]
};
it('requires a matching link and valid report, with no fallback to another learner',()=>{
  expect(parseFamily({links,report},null)).toBeNull();
  expect(parseFamily({links,report},'other')).toBeNull();
  expect(parseFamily({links,report:null},id)).toBeNull();
  expect(parseFamily({links,report:{...report,classes:[{...report.classes[0],completed:4}]}},id)).toBeNull();
});
it('preserves zero scores and uses only the supplied exam scale',()=>{
  expect(points(0,10)).toBe('0 / 10');
  expect(points(2,null)).toBe('2 points');
  expect(points(null,10)).toBe('');
});
it('shows results and escapes feedback without passing answers through',()=>{
  const family=parseFamily({links,report},id)!;
  expect(JSON.stringify(family)).not.toContain('private');
  const html=renderToStaticMarkup(<FamilyReport family={family}/>);
  for(const label of ['1 of 3 recordings','0 / 10','4 / 5','&lt;script&gt;test','aria-current="page"'])expect(html).toContain(label);
  expect(html).not.toContain('<script>');
});
it('presents a selection before showing any progress',()=>{
  for(const choices of [links,[]]){
    const family=parseFamily({links:choices,report:null},null)!;
    const html=renderToStaticMarkup(<FamilyReport family={family}/>);
    expect(html).toContain(choices.length?'Choose a learner':'No verified learners');
    expect(html).not.toContain('Attendance and recordings');
  }
});
