const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function setup({ duplicate = false, insertError = null, fullName = "Ayşe Yılmaz", manager = "owner", kind = "password", role = "guardian", method = "email", email = "someone@example.invalid" } = {}) {
  const tasks = [];
  const rows = [];
  const pushes = [];
  const code = ts.transpileModule(fs.readFileSync("app/api/auth/support-request/route.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} };
  const admin = {
    from(table) {
      const query = {
        select() { return query; },
        eq() { return query; },
        contains() { return query; },
        ilike() { return query; },
        gte() { return query; },
        limit() { return query; },
        in() { return query; },
        insert(entries) { rows.push(...entries); return query; },
        async maybeSingle() {
          if (table === "organizations") return { data: { id:"org-1" } };
          if (table === "profiles") {
            return { data: { id: "account-1", organization_id: "org-1", full_name: fullName, role, email } };
          }
          return { data: duplicate ? { id: "existing" } : null };
        },
        then(resolve) {
          return Promise.resolve(table === "profiles"
            ? { data: [{ id: "manager-1", role: manager }] }
            : { data: [{ id: "notification-1", recipient_profile_id: "manager-1" }], error: insertError }
          ).then(resolve);
        },
      };
      return query;
    },
  };
  new Function("module", "exports", "require", "process", "console", code)(
    mod, mod.exports, (name) => {
      if (name === "next/server") {
        return {
          after: (fn) => tasks.push(fn),
          NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) },
        };
      }
      if (name === "@supabase/supabase-js") return { createClient: () => admin };
      if (name === "@/lib/notifications/create-notification") {
        return { deliverLoginSupportPush: async (targets) => pushes.push(...targets) };
      }
      throw new Error(name);
    },
    { env: { NEXT_PUBLIC_SUPABASE_URL: "https://test.invalid", SUPABASE_SERVICE_ROLE_KEY: "test" } },
    { error() {} },
  );
  const submit = () => mod.exports.POST({ json: async () => ({
    kind,
    role: "guardian",
    method,
    identifier: method === "phone" ? "05550000000" : "someone@example.invalid",
    message: "Özel destek mesajı",
  }) });
  return { submit, rows, tasks, pushes };
}

test("login support persists the request before scheduling a privacy-safe push", async () => {
  const { submit, rows, tasks, pushes } = setup();
  assert.equal((await submit()).status, 200);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].recipient_profile_id, "manager-1");
  assert.equal(rows[0].push_requested, true);
  assert.match(rows[0].message, /Özel destek mesajı/);
  assert.equal(pushes.length, 0);
  assert.equal(tasks.length, 1);
  await tasks[0]();
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].profileId, "manager-1");
  assert.equal(pushes[0].notificationId, "notification-1");
  assert.equal(pushes[0].targetPath, "/kullanicilar-ve-yetkiler?profile=account-1");
  assert.equal(pushes[0].body, "Ayşe Yılmaz · Veli\nHesabı inceleyin.");
  assert.doesNotMatch(JSON.stringify(pushes), /someone@|Kursiyer|Özel destek mesajı/);
});

test("duplicate or unsuccessfully saved requests do not schedule pushes", async () => {
  const duplicate = setup({ duplicate: true });
  assert.equal((await duplicate.submit()).body.duplicate, true);
  assert.equal(duplicate.rows.length, 0);
  assert.equal(duplicate.tasks.length, 0);

  const failed = setup({ insertError: { message: "Write failed" } });
  assert.equal((await failed.submit()).status, 500);
  assert.equal(failed.tasks.length, 0);
});

test("restricted recipients, mismatches and unsafe profile names stay anonymous", async () => {
  for (const opts of [{manager:"branch_manager"}, {role:"coach"}, {email:"other@example.invalid"},
    {fullName:"05555555555"}, {fullName:"a@example.com"}, {fullName:"Ayşe\nYılmaz"}, {fullName:null}]) {
    const q = setup(opts);
    await q.submit();
    await q.tasks[0]();
    assert.equal(q.pushes[0].body, "Veli · Talebi inceleyin.");
    assert.equal(q.pushes[0].targetPath, "/bildirimler");
  }
});

test("renewal, contact and login issues give managers appropriate actions", async () => {
  for (const [kind,path] of [["renewal","/kayit-yenilemeleri"],["contact","/bildirimler"],["login_error","/kullanicilar-ve-yetkiler?profile=account-1"]]) {
    const q = setup({kind,manager:"admin"});
    await q.submit();
    await q.tasks[0]();
    assert.match(q.pushes[0].body, /^Ayşe Yılmaz · Veli/);
    assert.equal(q.pushes[0].targetPath,path);
  }
});

test("phone reset errors preview a name without exposing the phone or message", async () => {
  const q = setup({method:"phone", kind:"password_reset_error"});
  await q.submit();
  await q.tasks[0]();
  assert.equal(q.pushes[0].severity, "warning");
  assert.match(q.pushes[0].body, /^Ayşe Yılmaz · Veli/);
  assert.doesNotMatch(JSON.stringify(q.pushes), /5550000000|Özel destek mesajı/);
});
