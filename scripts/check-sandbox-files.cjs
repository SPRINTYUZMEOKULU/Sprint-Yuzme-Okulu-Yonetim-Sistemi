// Read-only test. Never print provider payloads or credentials.
const fs=require("node:fs"),ts=require("typescript")
function load(name){
 const mod={exports:{}}
 const src=fs.readFileSync("lib/invoicing/"+name+".ts","utf8")
 const code=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText
 new Function("require","exports",code)(n=>n==="server-only"?{}:n==="./esmm-report-status"?load("esmm-report-status"):require(n),mod.exports)
 return mod.exports
}
async function check(){
 const env=process.env
 const db=require("@supabase/supabase-js").createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
 const {data:r,error}=await db.from("isnet_esmm_sandbox_runs").select("test_company_code,ettn,provider_document_number").eq("organization_id",env.ISNET_LIVE_ORGANIZATION_ID).eq("state","provider_report_accepted").order("created_at",{ascending:false}).limit(1).single()
 if(error||!r)throw Error()
 const {IsnetEsmmTestClient}=load("isnet-esmm-test")
 const rows=await new IsnetEsmmTestClient(r.test_company_code).searchByEttn(r.ettn,true)
 if(rows.length!==1)throw Error()
 const doc=rows[0]
 const keys=Object.keys(doc).filter(k=>/pdf|xml/i.test(k)&&/^[a-zA-Z]+$/.test(k))
 console.log("FIELDS",keys.join(","))
 function read(type){
  const key=keys.find(k=>k.toLowerCase().includes(type)&&typeof doc[k]==="string"&&doc[k].length>32)
  if(!key)return Buffer.alloc(0)
  return Buffer.from(doc[key],doc[key].trim().startsWith("<")?"utf8":"base64")
 }
 const pdf=read("pdf"),xml=read("xml")
 console.log("BYTES",pdf.length,xml.length)
 const check=load("esmm-test-evidence").verifyEsmmGibTestEvidence({expectedEttn:r.ettn,searchedEttn:doc.ETTN,expectedDocumentNumber:r.provider_document_number,returnedDocumentNumber:doc.DocumentNumber,reportStatus:doc.ReportStatus,xml:xml.toString("utf8"),pdf})
 console.log(check.accepted?"TEST_FILES_OK":check.problems.join(" "))
 if(!check.accepted)process.exitCode=1
}
check().catch(()=>{console.error("TEST_FILES_UNAVAILABLE");process.exitCode=1})
