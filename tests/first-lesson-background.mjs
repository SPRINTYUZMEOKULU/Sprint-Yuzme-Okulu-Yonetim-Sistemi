import assert from "node:assert/strict";
import {stripTypeScriptTypes} from "node:module";
import {readFileSync} from "node:fs";

const code=readFileSync("lib/notifications/first-lesson-background.ts","utf8")
  .replace(/^import .*$/gm,"").replace("export async function","async function");
const build=new Function("firstLessons","createNotification",stripTypeScriptTypes(code)+"\nreturn runFirstLessonBackground;");
let due=[{row:{id:"e1",branch_id:"b",group_id:"g"},lesson:{date:"2026-12-21",startTime:"08:00"},student:{id:"s",first_name:"Test"}}];
const rows=[],keys=new Set();
const db={from(table){
  assert.equal(table,"system_notifications");
  const q={data:rows.filter(r=>!r.is_read),select(){return q},eq(){return q},update(){return q},
    in(field,ids){for(const row of rows)if(ids.includes(row.id))row.is_read=true;return q;}};
  return q;
}};
const run=build(async()=>due,async input=>{
  assert.equal(input.push,true);
  assert.equal(input.targetPath,"/baslayacak-kursiyerler");
  assert.doesNotMatch(input.pushPreview+input.title,/Test/);
  assert.equal(input.metadata.branch_id,"b");
  const fresh=!keys.has(input.dedupeKey);
  keys.add(input.dedupeKey);
  if(fresh)rows.push({id:rows.length,entity_id:input.entityId,is_read:false});
  return {notificationIds:fresh?[rows.length]:[],push:{sent:Number(fresh),failed:0}};
});
assert.equal((await run(db,"org")).pushSent,1);
assert.equal((await run(db,"org")).pushSent,0);
due[0].lesson.startTime="09:00";
assert.deepEqual(await run(db,"org"),{created:1,resolved:1,pushSent:1,pushFailed:0});
due=[];
assert.equal((await run(db,"org")).resolved,1);
assert.ok(rows.every(r=>r.is_read));
console.log("First lesson background simulation passed");
