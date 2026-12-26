import {verifyCancellationMessage,recordCancellationMessageOpened,confirmCancellationMessageSent} from "@/app/ders-operasyonlari/actions";

export async function POST(req: Request) {
  const reply=(ok:boolean,message:string,status=200)=>Response.json({ok,message},{status,headers:{"Cache-Control":"private, no-store"}});
  const origin=req.headers.get("origin");
  if (!origin || (origin!==new URL(req.url).origin && !["https://kayit.sprintyuzmekursu.com","https://panel.larayuzmekursu.com"].includes(origin)) ||
      (req.headers.has("sec-fetch-site") && req.headers.get("sec-fetch-site")!=="same-origin") ||
      req.headers.get("content-type")?.split(";")[0]!=="application/json") return reply(false,"Geçersiz istek.",403);
  const body=await req.json().catch(()=>null);
  if(typeof body?.studentId!=="string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.studentId) ||
     typeof body.message!=="string" || !body.message.trim() || body.message.length>12000) return reply(false,"Eksik mesaj bilgisi.",400);
  const input={studentId:body.studentId,message:body.message};
  try {
    if(body.action==="opened"){
      const result=await recordCancellationMessageOpened(input);
      return reply(result.ok,result.ok?"":"Açılma kaydı doğrulanamadı.");
    }
    if(body.action!=="verify" && body.action!=="confirm")return reply(false,"Geçersiz işlem.",400);
    const result=body.action==="verify"?await verifyCancellationMessage(input):await confirmCancellationMessageSent(input);
    return reply(result.ok,result.message);
  } catch {
    return reply(false,"Oturumu ve işlem geçmişini kontrol edin. Mesajı tekrar göndermeyin.",503);
  }
}
