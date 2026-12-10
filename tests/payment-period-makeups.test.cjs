const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function load(path, db) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
  }).outputText;
  new Function("exports", "require", js)(exports, name => {
    if (name === "server-only") return {};
    if (name === "@/lib/supabase/server") return {createClient: () => db};
    return load(name.slice(2) + ".ts", db);
  });
  return exports;
}

test("payments isolate scheduled renewals and count only pending makeups for the active period", async () => {
  const tables = {
    students: [{id:"s",status:"active"}],
    student_enrollments: [
      {student_id:"s",id:"new",status:"scheduled",start_date:"2026-12-13"},
      {student_id:"s",id:"current",status:"active",total_lessons:8,used_lessons:8,planned_end_date:"2026-11-29"}
    ],
    student_compensation_lessons: [
      ["current","planned","2026-12-12"],["current","completed","2026-12-06"],
      ["current","cancelled","2026-12-20"],["old","planned","2027-01-01"]
    ].map(([enrollment_id,status,lesson_date]) => ({student_id:"s",enrollment_id,status,lesson_date}))
  };
  const db = {rpc:async()=>({}),from(name) {
    const chain = {data:tables[name] || []};
    for (const key of ["select","eq","in","order","range"]) chain[key] = () => chain;
    return chain;
  }};
  const {loadPaymentCenter} = load("app/odemeler/load-payment-center.ts", db);
  const [s] = (await loadPaymentCenter("org")).preparedStudents;
  assert.equal(s.normal_remaining,0);
  assert.equal(s.compensation_remaining,1);
  assert.equal(s.remaining_lessons,1);
  assert.equal(s.completed_makeups,1);
  assert.equal(s.end_date,"2026-12-12");
  assert.deepEqual(s.makeup_dates,["2026-12-12"]);
  assert.equal(s.renewal_planned,true);
  assert.equal(s.renewal_start,"2026-12-13");
  tables.student_compensation_lessons[0].status="cancelled";
  const [after] = (await loadPaymentCenter("org")).preparedStudents;
  assert.equal(after.remaining_lessons,0);
  assert.equal(after.end_date,"2026-11-29");
});
