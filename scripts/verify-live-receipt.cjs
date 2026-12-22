// Run in the isolated server-side build environment. Never log the issuer or the SOAP payload.
const fs=require('node:fs'),ts=require('typescript'),crypto=require('node:crypto');
async function check(){
 const env=process.env;
 const db=require('@supabase/supabase-js').createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
 const {data:org,error}=await db.from("organizations").select("id").eq("is_active",true).eq("name","Sprint Yüzme Okulu").single();
 if(error||!org||!/^[a-f0-9-]{36}$/i.test(org.id)) throw Error();
 const {data:i}=await db.from("isnet_live_issuers").select("tax_code").eq("organization_id",org.id).single();
 if(!/^\d{10,11}$/.test(i?.tax_code||""))throw Error();
 console.log("ISSUER_OK");
 const code=ts.transpileModule(fs.readFileSync("lib/invoicing/isnet-esmm-test.ts","utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const lib={};new Function("require","exports",code)(n=>n==="server-only"?{}:require(n),lib);
 const client=new lib.IsnetEsmmLiveClient(i.tax_code);
 const health=await client.health();if(!health.healthy)throw Error();
 console.log("HEALTH_OK");
 const rows=await client.searchByEttn(crypto.randomUUID(),false);
 if(rows.length!==0)throw Error();
 console.log("SEARCH_OK");
 if(env.PREPARE_PRIVATE_CONFIG==="1"){
 fs.writeFileSync("/private/issuer.env","ISNET_LIVE_ORGANIZATION_ID="+org.id+"\nISNET_LIVE_ISSUER_TAX_CODE="+i.tax_code+"\n",{flag:"wx",mode:0o600});
 console.log("CONFIG_OK");
 }
}
check().catch(e=>{console.error("NOT_READY",["uncertain","not_sent","rejected"].includes(e?.kind)?e.kind:"check");process.exitCode=1});
