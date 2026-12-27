export type Counts={present:number;late:number;absent:number;excused:number};

export function attendanceRate({present,late,absent}:Counts){
  const attended=present+late;
  const eligible=attended+absent;
  return eligible ? (100*attended/eligible).toFixed(1)+'%' : 'No eligible marks';
}
