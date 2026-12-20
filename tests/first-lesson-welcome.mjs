import assert from "node:assert/strict";
import {stripTypeScriptTypes} from "node:module";
import {readFileSync} from "node:fs";
const src=["lib/enrollment/starting.ts","lib/dashboard/cancellation-summary.ts","lib/enrollment/first-day.ts"].map(file=>readFileSync(file,"utf8")).join("\n");
const {reminderDay,firstLessons,welcomeText}=await import("data:text/javascript,"+encodeURIComponent(stripTypeScriptTypes(src.replace(/^import .*$/gm,""))));
const date="2026-12-20";
const at=t=>Date.parse("2026-12-"+t+":00+03:00");
for(const [lesson,now,expected] of [
  ["19:00","20T08:59",null],["19:00","20T09:00","Bugün"],["19:00","20T19:00",null],
  ["08:00","19T17:59",null],["08:00","19T18:00","Yarın"],["08:00","20T00:00","Bugün"],["08:00","20T08:00",null],
  ["12:00","19T19:00",null],["12:00","20T09:00","Bugün"]
]) assert.equal(reminderDay(date,lesson,at(now)),expected);
const base={id:"e",student_id:"s",start_date:"2026-12-19",lesson_weekdays:[7],group_id:"g"};
const schedule={id:"l",group_id:"g",weekday:0,start_time:"19:00"};
async function count(overrides={}){
 const rows={students:[{id:"s"}],student_enrollments:[base],lesson_schedules:[schedule,{...schedule,weekday:6}],...overrides};
 const db={from(table){const q={data:rows[table]||[]};for(const op of ["select","eq","is","in","gte","lte"]) q[op]=()=>q;return q;}};
 return (await firstLessons(db,"org",undefined,at("20T09:00"))).length;
}
assert.equal(await count(),1);
assert.equal(await count({student_enrollments:[base,{...base,id:"old"}]}),0);
assert.equal(await count({attendance_records:[{student_id:"s"}]}),0);
assert.equal(await count({student_activity_logs:[{student_id:"s",activity_type:"legacy_transfer_manager_confirmed"}]}),0);
assert.equal(await count({lesson_session_exceptions:[{lesson_date:date,schedule_id:"l"}]}),0);
assert.equal(await count({student_enrollments:[{...base,lesson_weekdays:[6]}]}),0);
assert.match(welcomeText(true,"Deniz","Ece","Yarın","08:00","Havuz",""),/Velimiz \*Ece\*,[\s\S]*Yarın \*Deniz\*/);
assert.match(welcomeText(false,"Deniz","","Bugün","19:00","Havuz",""),/Kursiyerimiz \*Deniz\*,[\s\S]*Bugün ilk yüzme dersiniz/);
for(const child of [true,false]){
  const message=welcomeText(child,"Deniz","Ece","Bugün","19:00","Havuz","https://example.org");
  assert.match(message,/SPRİNT yüzme bonesi hediyemiz/);
  assert.doesNotMatch(message,/talep edebilirsiniz|Boneniz yoksa/i);
  assert.doesNotMatch(message,/\p{Extended_Pictographic}|heyecanla bekliyoruz/u);
  assert.match(message,/SPRİNT’e hoş geldiniz/);
  assert.match(message,/Herhangi bir sorunuz olursa bizimle iletişime geçebilirsiniz\.\n\*SPRİNT Bilgilendirme Hattı\*\n0551 896 83 19/);
  const gear=message.split("\n").find(line=>line.startsWith("Mayo"));
  assert.ok(gear && !/bone/i.test(gear) && /Mayo.*gözlüğü.*havlu.*terliğini/.test(gear));
}
console.log("29 first lesson checks passed");
