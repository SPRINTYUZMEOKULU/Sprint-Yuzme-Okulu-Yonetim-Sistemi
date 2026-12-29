const {test}=require("node:test");
const assert=require("node:assert/strict");
const ts=require("typescript");
const {renderToStaticMarkup}=require("react-dom/server");
const React=require("react");
const source=require("node:fs").readFileSync(require("node:path").join(__dirname,"../app/components/message-text.tsx"),"utf8");
const mod={exports:{}};
new Function("exports","require",ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(mod.exports,require);
const render=text=>renderToStaticMarkup(React.createElement(mod.exports.default,{text}));
const visible=text=>render(text).replace(/<[^>]+>/g,"");
test("WhatsApp bold and italic preserve Turkish text, lines and emoji",()=>{
 const text="*SPRİNT YÜZME OKULU*\n_Meltem Şubesi – Yılbaşı Duyurusu_\n\n📅 *1 Ocak Cuma*";
 assert.match(render(text),/<strong[^>]*>1 Ocak Cuma<\/strong>/);
 assert.match(render(text),/<em[^>]*>Meltem Şubesi – Yılbaşı Duyurusu<\/em>/);
 assert.equal(visible(text),text.replace(/[*_]/g,""));
});
test("nested emphasis, punctuation, strikethrough and unpaired markers",()=>{
 assert.equal(visible("*_Kalın italik_* · ~eski~ **yeni**. *açık"),"Kalın italik · eski yeni. *açık");
 assert.equal(visible("5 * 4 = 20, 19:00 – 20:00"),"5 * 4 = 20, 19:00 – 20:00");
});
test("links, field keys and markup remain text",()=>{
 const raw="https://example.org/a_b_c?x=1 {kayit_bitis_tarihi} A_B_C";
 assert.equal(visible(raw),raw);
 assert.doesNotMatch(render("*<img src=x>*"),/<img/);
});
