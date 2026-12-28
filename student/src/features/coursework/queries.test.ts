import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { academyFetch } from "@/lib/supabase/academyFetch";
import { courseworkPage, deadline, listCoursework } from "./queries";

vi.mock("server-only", () => ({}));
const academy = "11111111-1111-4111-8111-111111111111";
const learner = "22222222-2222-4222-8222-222222222222";
const classId = "33333333-3333-4333-8333-333333333333";
const options = {academy, learner, page:1, past:false, now:"2026-12-01T00:00:00.000Z"};
const member = {student_id:learner, status:"active", organisation_id:academy};
const course = {id:classId,name:"Physics",term:"A",organisation_id:academy,enrolments:[member]};
const assignment = {
  id:"item",organisation_id:academy,status:"published",name:"Practice",description:"Work in pairs",
  due_at:null,total_marks:0,course_id:classId,course,organisations:{timezone:"Asia/Colombo"},
};
const general = {...assignment,id:"all",course_id:null,course:null};

function fixture(rows:unknown[],failed=false) {
  const calls:URL[]=[];
  const origin="https://example.invalid";
  const send:typeof fetch=async input=>{
    calls.push(new URL((input as Request).url));
    return failed ? Response.json({message:"private"},{status:403}) : Response.json(rows);
  };
  const db=createClient(origin,"test",{global:{fetch:academyFetch(origin,academy,send)},auth:{persistSession:false}});
  return {calls,db};
}

it("includes academy-wide and active class assignments, including zero marks",async()=>{
  const {db,calls}=fixture([general,assignment]);
  const result=await listCoursework(db,options);
  expect(result?.items.map(i=>i.audience)).toEqual(["Academy-wide","Physics · A"]);
  expect(result?.items[1].marks).toBe(0);
  const params=calls[0].searchParams;
  expect(params.get("organisation_id")).toBe("eq."+academy);
  expect(params.get("status")).toBe("eq.published");
  expect(params.get("course.enrolments.student_id")).toBe("eq."+learner);
  expect(params.get("course.enrolments.status")).toBe("eq.active");
  expect(params.getAll("or")).toEqual(["(course_id.is.null,course.not.is.null)","(due_at.is.null,due_at.gte."+options.now+")"]);
});
it("hides paused, unrelated and unpublished work even if a staff policy allows it",async()=>{
  const {db}=fixture([
    {...assignment,course:null},{...assignment,course:{...course,enrolments:[]}},
    {...assignment,course:{...course,enrolments:[{...member,status:"paused"}]}},
    {...assignment,course:{...course,enrolments:[{...member,student_id:"other"}]}},
    {...assignment,course:{...course,organisation_id:"other"}},
    {...general,organisation_id:"other"},{...general,status:"draft"},{...assignment,status:"archived"},
  ]);
  expect((await listCoursework(db,options))?.items).toEqual([]);
});
it("filters the class view and supports embedded one-item arrays",async()=>{
  const {db,calls}=fixture([general,{...assignment,course:[course]}]);
  expect((await listCoursework(db,{...options,classId}))?.items.map(i=>i.id)).toEqual(["item"]);
  expect(calls[0].searchParams.get("course_id")).toBe("eq."+classId);
});
it("pages past deadlines in stable order with one lookahead row",async()=>{
  const {db,calls}=fixture(Array(11).fill(general));
  const result=await listCoursework(db,{...options,page:2,past:true});
  expect(result?.items).toHaveLength(10);
  expect(result?.more).toBe(true);
  const params=calls[0].searchParams;
  expect(params.get("due_at")).toBe("lt."+options.now);
  expect(params.get("order")).toBe("due_at.desc.nullslast,id.asc");
  expect(params.get("offset")).toBe("10");
});
it("distinguishes a failed query from no assignments and requires an academy",async()=>{
  const {db,calls}=fixture([],true);
  expect(await listCoursework(db,{...options,academy:null})).toBeNull();
  expect(calls).toHaveLength(0);
  expect(await listCoursework(db,options)).toBeNull();
  expect(await listCoursework(fixture([]).db,options)).toEqual({items:[],more:false});
});
it("formats academy deadlines across midnight and handles invalid dates or zones",()=>{
  expect(deadline("2026-12-01T19:00:00Z","Asia/Colombo")).toContain("2 Dec 2026, 00:30");
  expect(deadline("2026-12-01T19:00:00Z","Invalid")).toContain("UTC");
  expect(deadline(null,null)).toBe("No deadline");
  expect(deadline("not-a-date",null)).toBe("Deadline unavailable");
});
it("bounds page input",()=>{
  expect(courseworkPage("21")).toBe(21);
  for(const input of [undefined,["2"],"0","-1","1.5","100000"])expect(courseworkPage(input)).toBe(1);
});
