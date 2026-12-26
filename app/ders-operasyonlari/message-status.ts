type Input={studentId:string;message:string};
// A backgrounded WhatsApp handoff must not refresh the current React page.
async function requestStatus(action:"verify"|"opened"|"confirm",input:Input){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),20000);
  try{
    const response=await fetch("/api/lesson-message-status",{
      method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",
      cache:"no-store",redirect:"error",keepalive:action!=="verify",signal:controller.signal,
      body:JSON.stringify({action,studentId:input.studentId,message:input.message})
    });
    const data=await response.json();
    if(typeof data?.ok==="boolean" && typeof data.message==="string")
      return {ok:response.ok&&data.ok,message:data.message};
  }catch{/* Network changes and session redirects stay local to the message. */}
  finally{clearTimeout(timer);}
  return {ok:false,message:action==="confirm"?"Onay doğrulanamadı. Tekrar göndermeden önce işlem geçmişini kontrol edin.":"Mesaj doğrulanamadı. Bağlantıyı ve oturumunuzu kontrol edin."};
}
export const verifyCancellationMessage=(input:Input)=>requestStatus("verify",input);
export const recordCancellationMessageOpened=(input:Input)=>requestStatus("opened",input);
export const confirmCancellationMessageSent=(input:Input)=>requestStatus("confirm",input);
