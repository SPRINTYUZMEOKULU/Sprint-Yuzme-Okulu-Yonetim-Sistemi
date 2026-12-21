const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");

function load(fileName, names, globals = {}) {
  const source = fs.readFileSync(fileName, "utf8") + "\nexport { " + names + " };";
  const {outputText} = ts.transpileModule(source, {fileName, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  }});
  const out = {};
  new Function("exports", "require", ...Object.keys(globals), outputText)(out, () => ({}), ...Object.values(globals));
  return out;
}

test("only confirmed SprintOS notifications close and unknown IDs stay visible", async () => {
  const closed = [];
  const make = id => ({data:{notificationId:id}, tag:"sprintos-"+id, close:()=>closed.push(id)});
  const a = make("11111111-1111-4111-8111-111111111111");
  const b = make("22222222-2222-4222-8222-222222222222");
  const notices = [a, b, {...a, tag:"other"}, make("invalid")];
  const api = load("app/components/live-notification-center.tsx", "displayedNotifications, closeConfirmed", {
    Notification:{permission:"granted"},
    navigator:{serviceWorker:{getRegistration:async()=>({getNotifications:async()=>notices})}},
  });
  const shown = await api.displayedNotifications();
  assert.deepEqual(shown, [a,b]);
  api.closeConfirmed(shown, new Set());
  assert.deepEqual(closed, []);
  api.closeConfirmed(shown, new Set([a.data.notificationId]));
  assert.deepEqual(closed, [a.data.notificationId]);
});

test("later devices share the same deadline and unrestricted messages retain defaults", () => {
  const {remainingSeconds} = load("lib/notifications/create-notification.ts", "remainingSeconds", {Date:{now:()=>10000}});
  assert.equal(remainingSeconds(), undefined);
  assert.equal(remainingSeconds(130000), 120);
  assert.equal(remainingSeconds(12500), 2);
  assert.equal(remainingSeconds(9000), 0);
});
