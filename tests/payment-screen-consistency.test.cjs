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

test("package receipts exclude reversals and separate debt collections", async () => {
  const { isCollectedPayment, packageCollections } = await loadTS("../lib/guardian/payment-summary.ts");
  const statuses = ["received", "paid", "completed", "recorded", "pending", "failed", "refunded", "cancelled", null];
  const rows = statuses.map((payment_status, index) => ({ id: String(index), payment_status, amount: 100 }));
  rows.push({ id: "void", payment_status: "received", cancelled_at: "2026-12-16", amount: 900 });
  const received = rows.filter(isCollectedPayment);
  assert.deepEqual(received.map(row => row.id), ["0", "1", "2", "3"]);
  assert.equal(packageCollections(received, new Set(["2"])), 300);
});

test("history uses Turkish method, handover and payment labels", async () => {
  const { paymentMethodLabel, cashStatusLabel } = await loadTS("../lib/guardian/payment-display.ts");
  const { paymentPresentation } = await loadTS("../lib/guardian/payment-summary.ts");
  assert.equal(paymentMethodLabel("bank_transfer"), "Havale");
  assert.equal(cashStatusLabel("handoff_pending"), "Teslim Onayı Bekliyor");
  assert.equal(paymentPresentation("refunded").label, "İade edildi");
});
