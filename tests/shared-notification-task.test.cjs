const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

function actions() {
  let actor = "sprint";
  let task;
  let notifications = 0;
  let closed = false;
  const recipients = ["sprint", "kezban"].map((id) => ({ id, recipient_profile_id: id }));
  const enrollment = { id: "period", student_id: "student", payment_due_date: "2026-12-06" };
  const db = {
    from(table) {
      const query = {
        select: () => query, eq: () => query,
        maybeSingle: async () => ({ data: table === "student_enrollments" ? enrollment :
          table === "students" ? { first_name: "Deniz" } : task }),
        then(resolve) {
          resolve({ data: recipients.map((row) => ({ ...row, is_read: closed })) });
        },
      };
      if (table === "shared_notification_tasks") {
        query.insert = async (row) => {
          if (task) return { error: { code: "23505" } };
          task = row;
          return { error: null };
        };
      }
      return query;
    },
    async rpc(_function, args) {
      if (!task || task.claimed_by !== args.p_actor_id || task.completed_at) return { data: false };
      task.completed_at = "now";
      closed = true;
      return { data: true };
    },
  };
  const imports = {
    "@/lib/auth/profile": { requireProfile: async () => ({ organization_id: "org", id: actor, role: "admin", is_active: true }) },
    "@/lib/settings/server": { settingsAdmin: () => db },
    "@/lib/supabase/server": { createClient: async () => db },
    "@/lib/notifications/create-notification": {
      createNotification: async (input) => {
        assert.deepEqual(input.recipientProfileIds, ["kezban"]);
        assert.equal(input.historyOnly, true);
        assert.equal(input.push, false);
        notifications++;
        return { ok: true, push: { failed: 0 } };
      },
    },
  };
  const module = { exports: {} };
  const source = readFileSync("app/ogrenciler/[id]/notification-task-actions.ts", "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("require", "module", "exports", js)((key) => imports[key], module, module.exports);
  return {
    act(as, operation) {
      actor = as;
      return module.exports.updateNotificationTask("student", "period", "payment_due", operation);
    },
    count: () => notifications,
  };
}

test("two staff cannot open the same reminder and completion leaves one silent history entry", async () => {
  const task = actions();
  const [first, second] = await Promise.all([task.act("sprint", "claim"), task.act("kezban", "claim")]);
  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
  assert.equal((await task.act("kezban", "complete")).ok, false);
  assert.equal((await task.act("sprint", "complete")).completed, true);
  assert.equal((await task.act("kezban", "status")).completed, true);
  assert.equal((await task.act("sprint", "complete")).ok, false);
  assert.equal(task.count(), 1);
});
