const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const source = require("node:fs").readFileSync("app/odemeler/payments-client.tsx","utf8");
const logic = source.slice(source.indexOf("const quickFilters ="),source.indexOf("type MessageType ="));
const {quickFilters,paymentFilter,filterUrl} = new Function(ts.transpile(logic,{target:ts.ScriptTarget.ES2020})+";return {quickFilters,paymentFilter,filterUrl}")();
test("Geri dönüşte ödeme filtresi ve sayfa bağlamı korunur",()=>{
  const original="https://example.org/odemeler?gorunum=bu-hafta-vade#liste";
  for(const key of quickFilters){
    const entry=new URL(filterUrl(original,key),original);
    assert.equal(paymentFilter(entry.searchParams.get("filtre")),key);
    assert.equal(entry.searchParams.get("gorunum"),"bu-hafta-vade");
    assert.equal(entry.hash,"#liste");
    assert.equal(filterUrl(entry.href,"all"),"/odemeler?gorunum=bu-hafta-vade#liste");
  }
  assert.equal(paymentFilter("unknown"),"all");
});