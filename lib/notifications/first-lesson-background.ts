import { firstLessons } from "@/lib/enrollment/first-day";
import { createNotification } from "@/lib/notifications/create-notification";

const eventKey = "starting_students_one_hour"; // Existing inbox filter and navigation key.

export async function runFirstLessonBackground(
  db: Parameters<typeof firstLessons>[0],
  organizationId: string,
) {
  const due = await firstLessons(db, organizationId);
  const totals = { created: 0, resolved: 0, pushSent: 0, pushFailed: 0 };
  const current = new Set<string>();
  const {data, error} = await db.from("system_notifications")
    .select("id,entity_id,is_read").eq("organization_id",organizationId)
    .eq("event_key",eventKey).eq("is_read",false);
  if(error) throw error;

  for(const {row,lesson,student} of due){
    const key = [row.id, lesson.date, lesson.startTime].join(":");
    current.add(key);
    const when = lesson.date.split("-").reverse().join(".")+" · "+lesson.startTime;
    const name = [student.first_name,student.last_name].filter(Boolean).join(" ");
    const result = await createNotification({
      organizationId, category:"students", eventKey, notificationType:eventKey,
      title:"İlk ders · "+when,
      body:name+" ilk yüzme dersine başlayacak. Karşılama mesajını kontrol edin.",
      pushPreview:"Yeni kursiyer ilk dersine başlıyor. Ayrıntılar için SprintOS’u açın.",
      studentId:student.id, sourceType:"starting_students", sourceId:row.id,
      entityType:"first_lesson", entityId:key, targetPath:"/baslayacak-kursiyerler",
      metadata:{lesson_date:lesson.date,start_time:lesson.startTime,branch_id:row.branch_id,group_id:row.group_id},
      priority:"high",push:true,dedupeKey:"first-lesson:"+key,
    });
    totals.created+=result.notificationIds.length;
    totals.pushSent+=result.push.sent;
    totals.pushFailed+=result.push.failed;
  }

  // Resolve expired or cancelled sessions without deleting notification history.
  const stale=(data||[]).filter(n=>!current.has(n.entity_id)).map(n=>n.id);
  if(stale.length){
    const resolved=await db.from("system_notifications")
      .update({is_read:true,read_at:new Date().toISOString()})
      .eq("organization_id",organizationId).eq("event_key",eventKey).eq("is_read",false).in("id",stale);
    if(resolved.error) throw resolved.error;
    totals.resolved=stale.length;
  }
  return totals;
}
