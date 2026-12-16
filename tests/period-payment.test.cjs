const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { stripTypeScriptTypes } = require("node:module");

async function loadTS(path) {
  const source = readFileSync(resolve(__dirname, path), "utf8");
  const js = stripTypeScriptTypes ? stripTypeScriptTypes(source) : require("typescript").transpile(source, {
    module: require("typescript").ModuleKind.ESNext,
    target: require("typescript").ScriptTarget.ES2020,
  });
  return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
}

test("current and scheduled packages use their own receipts and exclude extra debt", async () => {
  const { periodPackageBalance, isCollectedPayment, guardianPaymentReminder } = await loadTS("../lib/guardian/payment-summary.ts");
  const extra = new Set(["extra"]);
  const rows = [
    {id:"advance", amount:2000, payment_status:"received"},
    {id:"extra", amount:900, payment_status:"paid"},
    {id:"void", amount:4000, payment_status:"received", cancelled_at:"2026-12-17"},
  ];
  assert.equal(periodPackageBalance(6000, rows.filter(isCollectedPayment), extra).remaining, 4000);
  assert.equal(periodPackageBalance(3000, [{id:"old", amount:3000}], extra).remaining, 0);
  assert.equal(guardianPaymentReminder({id:"new",start_date:"2026-12-17"}, 4000, [], null).state, "unscheduled");
});
