// Resolve unmocked imports relative to the application source, not the test file.
const path = require('node:path');
const fs = require('node:fs');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function projectModule(parent, id, overrides = {}, modules = new Map()) {
  if (Object.hasOwn(overrides, id)) return overrides[id];
  if (id === 'server-only' || id.endsWith('.css')) return {};
  if (!id.startsWith('.') && !id.startsWith('@/')) return require(id);
  const base = id.startsWith('@/') ? path.join(root, id.slice(2))
    : path.resolve(root, path.dirname(parent), id);
  const file = ['.ts', '.tsx', '/index.ts', '/index.tsx', ''].map(ext => base + ext)
    .find(candidate => fs.statSync(candidate, {throwIfNoEntry:false})?.isFile());
  if (!file || !file.startsWith(root + path.sep)) throw Error('Cannot resolve ' + id + ' from ' + parent);
  if (modules.has(file)) return modules.get(file).exports;
  const mod = {exports:{}};
  modules.set(file, mod);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    fileName:file, compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020,
      jsx:ts.JsxEmit.ReactJSX, esModuleInterop:true}
  }).outputText;
  const local = name => projectModule(file, name, overrides, modules);
  new Function('require', 'module', 'exports', code)(local, mod, mod.exports);
  return mod.exports;
}
module.exports = projectModule;
