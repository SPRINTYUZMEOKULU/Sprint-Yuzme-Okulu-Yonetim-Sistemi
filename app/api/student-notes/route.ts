import { istanbulReminderTime } from "@/lib/assistant/reminder";
import { attendanceOperationsDb } from "@/lib/attendance/operations-db";
import { loadVisibleRenewalNotes } from "@/lib/enrollment/renewal-lifecycle";
import {notifySharedNote,hideSharedNoteNotifications} from "@/lib/guardian/note-sharing";
import {revalidatePath} from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";

const staffRoles = [
  "owner",
  "admin",
  "branch_manager",
  "registration_staff",
  "accounting",
  "coach",
] as const;

const allowedNoteTypes = new Set([
  "general",
  "management",
  "coach",
  "health",
  "finance",
  "crm",
]);

const noteTypeAliases: Record<string, string> = {
  manager: "management",
  payment: "finance",
  registration: "crm",
};

function text(value: unknown, max = 4000) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function normalizeNoteType(value: unknown) {
  const raw = text(value, 50).toLowerCase();
  const normalized = noteTypeAliases[raw] || raw || "general";
  return allowedNoteTypes.has(normalized) ? normalized : "general";
}

function reminderIso(value: unknown) {
  const raw = text(value, 40);
  if (!raw) return null;
  const parsed = new Date(raw.length === 16 ? `${raw}:00+03:00` : raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

async function ensureStudent(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  studentId: string,
) {
  const { data } = await supabase
    .from("students")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("id", studentId)
    .eq("is_deleted", false)
    .maybeSingle();
  return Boolean(data?.id);
}

async function replaceReminder(args: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  organizationId: string;
  studentId: string;
  noteId: string;
  profileId: string;
  body: string;
  reminderAt: string | null;
}) {
  const { supabase, organizationId, studentId, noteId, profileId, body, reminderAt } = args;

  await supabase
    .from("student_activity_logs")
    .delete()
    .eq("organization_id", organizationId)
    .eq("student_id", studentId)
    .eq("activity_type", "student_note_reminder")
    .eq("source_type", "student_note")
    .eq("source_id", noteId);

  if (!reminderAt) return;

  const { error } = await supabase.from("student_activity_logs").insert({
    organization_id: organizationId,
    student_id: studentId,
    activity_type: "student_note_reminder",
    title: "Öğrenci notu hatırlatması",
    description: body,
    source_type: "student_note",
    source_id: noteId,
    performed_by: profileId,
    performed_at: new Date().toISOString(),
    reminder_at: reminderAt,
    reminder_completed: false,
  });

  if (error) throw new Error(error.message);
}

export async function GET(request: NextRequest) {
  const profile = await requireProfile([...staffRoles]);
  const organizationId = profile.organization_id;
  const studentId = text(request.nextUrl.searchParams.get("studentId"), 100);
  const selectedNoteId = text(request.nextUrl.searchParams.get("noteId"), 100);

  if (!organizationId || !studentId) {
    return NextResponse.json({ error: "Öğrenci bilgisi eksik." }, { status: 400 });
  }

  const supabase = await createClient();
  if (!(await ensureStudent(supabase, organizationId, studentId))) {
    return NextResponse.json({ error: "Öğrenci bulunamadı." }, { status: 404 });
  }

  const [{ data: notes, error: notesError }, { data: reminders, error: reminderError }, { data: completions, error: completionError }] =
    await Promise.all([
      supabase
        .from("student_notes")
        .select("id,note_type,body,target,is_guardian_visible,created_at,author_id")
        .eq("organization_id", organizationId)
        .eq("student_id", studentId)
        .order("created_at", { ascending: false }),
      supabase
        .from("student_activity_logs")
        .select("id,source_id,reminder_at,reminder_completed")
        .eq("organization_id", organizationId)
        .eq("student_id", studentId)
        .eq("activity_type", "student_note_reminder")
        .eq("source_type", "student_note"),
      supabase.from("student_timeline_events")
        .select("description,created_at,created_by")
        .eq("organization_id", organizationId)
        .eq("student_id", studentId)
        .eq("title", "Öğrenci notu tamamlandı")
        .order("created_at", { ascending: false }),
    ]);

  if (notesError || reminderError || completionError) {
    return NextResponse.json(
      { error: notesError?.message || reminderError?.message || completionError?.message || "Notlar yüklenemedi." },
      { status: 500 },
    );
  }

  const reminderMap = new Map(
    (reminders || []).map((item: any) => [String(item.source_id || ""), item]),
  );

  const currentNotes = await loadVisibleRenewalNotes(supabase, organizationId, studentId, notes || []);
  // A card can refer to a renewal that has since started. Keep the explicit
  // selected note available for review, without reviving old reminder banners.
  const visibleIds = new Set(currentNotes.map((note: any) => note.id));
  for (const event of completions || []) {
    const match = /^SPRINT_NOTE_COMPLETED:([a-f0-9-]{36})\n/i.exec(event.description || "");
    if (match) visibleIds.add(match[1]);
  }
  const visibleNotes = (notes || []).filter((note: any) => visibleIds.has(note.id) || note.id === selectedNoteId)
    .sort((a: any,b: any) => Number(b.id === selectedNoteId) - Number(a.id === selectedNoteId));
  const profileIds = Array.from(new Set([...visibleNotes.map((n: any) => n.author_id), ...(completions || []).map((n: any) => n.created_by)].filter(Boolean)));
  const { data: authors, error: authorsError } = profileIds.length ? await supabase.from("profiles").select("id,full_name,role").eq("organization_id", organizationId).in("id", profileIds) : { data: [], error: null };
  if (authorsError) return NextResponse.json({ error: authorsError.message }, { status: 500 });
  const authorMap = new Map((authors || []).map((person: any) => [String(person.id), { name: person.full_name || "İsim belirtilmemiş", role: person.role || "" }]));
  const completionMap = new Map<string, { reply: string; completed_at: string; author: { name: string; role: string } | null }>();
  for (const item of completions || []) {
    const match = /^SPRINT_NOTE_COMPLETED:([a-f0-9-]{36})\n([\s\S]*)$/i.exec(item.description || "");
    if (match && !completionMap.has(match[1])) completionMap.set(match[1], { reply: match[2], completed_at: item.created_at, author: authorMap.get(String(item.created_by)) || null });
  }

  return NextResponse.json({
    notes: visibleNotes.map((note: any) => {
      const reminder = reminderMap.get(String(note.id));
      return {
        ...note,
        author: authorMap.get(String(note.author_id)) || null,
        reminder_at: reminder?.reminder_at || null,
        reminder_completed: Boolean(reminder?.reminder_completed) || completionMap.has(String(note.id)),
        completion: completionMap.get(String(note.id)) || null,
      };
    }),
  });
}

export async function POST(request: NextRequest) {
  const profile = await requireProfile([...staffRoles]);
  const organizationId = profile.organization_id;
  const payload = await request.json().catch(() => ({}));
  const studentId = text(payload.student_id, 100);
  const body = text(payload.body, 4000);
  const noteType = normalizeNoteType(payload.note_type);
  const requestId = text(payload.request_id, 50);
  const reminderAt = requestId && payload.reminder_at ? istanbulReminderTime(text(payload.reminder_at, 40)) : reminderIso(payload.reminder_at);
  if (!profile.is_active || (requestId && (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestId) ||
      (payload.reminder_at && !reminderAt)))) {
    return NextResponse.json({ error: "Not isteğini ve hatırlatma tarihini kontrol edin." }, { status: 400 });
  }

  if (!organizationId || !studentId || !body) {
    return NextResponse.json({ error: "Not alanı zorunludur." }, { status: 400 });
  }

  const supabase = await createClient();
  if (!(await ensureStudent(supabase, organizationId, studentId))) {
    return NextResponse.json({ error: "Öğrenci bulunamadı." }, { status: 404 });
  }

  const fields = "id,note_type,body,target,is_guardian_visible,created_at,author_id";
  const { data: inserted, error } = await supabase
    .from("student_notes")
    .insert({
      ...(requestId ? { id: requestId } : {}),
      organization_id: organizationId,
      student_id: studentId,
      author_id: profile.id,
      note_type: noteType,
      body,
      is_guardian_visible: false,
    })
    .select(fields)
    .single();

  const duplicate = Boolean(requestId && error?.code === "23505");
  const note = duplicate ? (await supabase.from("student_notes").select(fields)
    .eq("organization_id", organizationId).eq("student_id", studentId).eq("author_id", profile.id)
    .eq("id", requestId).eq("body", body).maybeSingle()).data : inserted;
  if (!note) {
    return NextResponse.json({ error: error?.message || "Not kaydedilemedi." }, { status: 500 });
  }

  let reminderErrorMessage: string | undefined;
  try {
    if (requestId && reminderAt) {
      const { error: reminderError } = await supabase.from("student_activity_logs").upsert({
        id: requestId,
        organization_id: organizationId,
        student_id: studentId,
        activity_type: "student_note_reminder",
        title: "Öğrenci notu hatırlatması",
        description: body,
        source_type: "student_note",
        source_id: note.id,
        performed_by: profile.id,
        performed_at: new Date().toISOString(),
        reminder_at: reminderAt,
        reminder_completed: false,
      }, { onConflict: "id", ignoreDuplicates: true });
      if (reminderError) throw reminderError;
    } else if (!requestId) await replaceReminder({
      supabase,
      organizationId,
      studentId,
      noteId: note.id,
      profileId: profile.id,
      body,
      reminderAt,
    });
  } catch (reminderError: any) {
    if (!requestId) return NextResponse.json({ error: reminderError?.message || "Hatırlatma kaydedilemedi." }, { status: 500 });
    reminderErrorMessage = "Not kaydedildi. Hatırlatma kaydedilemedi. Aynı işlemi yeniden deneyebilirsiniz.";
  }

  if (!duplicate) await supabase.from("student_timeline_events").insert({
    organization_id: organizationId,
    student_id: studentId,
    event_type: "note_added",
    title: "Yeni not eklendi",
    description: body,
    created_by: profile.id,
  });

  revalidatePath(`/ogrenciler/${studentId}`);
  return NextResponse.json({ ok: true, reminderError: reminderErrorMessage, note: { ...note, reminder_at: reminderErrorMessage ? null : reminderAt } });
}

export async function PATCH(request: NextRequest) {
  const profile = await requireProfile([...staffRoles]);
  const organizationId = profile.organization_id;
  const payload = await request.json().catch(() => ({}));
  const studentId = text(payload.student_id, 100);
  const noteId = text(payload.id, 100);
  const body = text(payload.body, 4000);
  const noteType = normalizeNoteType(payload.note_type);
  const reminderAt = reminderIso(payload.reminder_at);

  if (!organizationId || !studentId || !noteId || !body) {
    return NextResponse.json({ error: "Not bilgisi eksik." }, { status: 400 });
  }

  const supabase = await createClient();
  if (payload.attendance_followup === true) {
    if (!(await ensureStudent(supabase, organizationId, studentId))) {
      return NextResponse.json({ error: "Öğrenci bulunamadı." }, { status: 404 });
    }
    const { error } = await attendanceOperationsDb().rpc("change_attendance_followup_note", {
      p_actor: profile.id, p_student: studentId, p_note: noteId, p_body: body,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
    for (const path of ["/", "/notlar", "/uyarilar", `/ogrenciler/${studentId}`]) revalidatePath(path);
    return NextResponse.json({ ok: true });
  }

  const { data: note, error } = await supabase
    .from("student_notes")
    .update({ body, note_type: noteType })
    .eq("organization_id", organizationId)
    .eq("student_id", studentId)
    .eq("id", noteId)
    .select("id,note_type,body,target,is_guardian_visible,created_at,author_id")
    .single();

  if (error || !note) {
    return NextResponse.json({ error: error?.message || "Not güncellenemedi." }, { status: 500 });
  }

  try {
    await replaceReminder({
      supabase,
      organizationId,
      studentId,
      noteId,
      profileId: profile.id,
      body,
      reminderAt,
    });
  } catch (reminderError: any) {
    return NextResponse.json({ error: reminderError?.message || "Hatırlatma güncellenemedi." }, { status: 500 });
  }

  await supabase.from("student_timeline_events").insert({
    organization_id: organizationId,
    student_id: studentId,
    event_type: "note_updated",
    title: "Öğrenci notu güncellendi",
    description: body,
    created_by: profile.id,
  });

  let warning:string|undefined;
  if(note.is_guardian_visible){try{await notifySharedNote(organizationId,studentId,noteId,body,profile.id);}catch{warning="Not güncellendi; veli bildirimi oluşturulamadı.";}}
  for(const path of ["/veli-mesajlar","/veli-gelisim","/veli-paneli",`/ogrenciler/${studentId}`])revalidatePath(path);
  return NextResponse.json({ ok: true, warning, note: { ...note, reminder_at: reminderAt } });
}

export async function DELETE(request: NextRequest) {
  const profile = await requireProfile([...staffRoles]);
  const organizationId = profile.organization_id;
  const payload = await request.json().catch(() => ({}));
  const studentId = text(payload.student_id, 100);
  const noteId = text(payload.id, 100);

  if (!organizationId || !studentId || !noteId) {
    return NextResponse.json({ error: "Silinecek not bulunamadı." }, { status: 400 });
  }

  const supabase = await createClient();
  if (payload.attendance_followup === true) {
    if (!(await ensureStudent(supabase, organizationId, studentId))) {
      return NextResponse.json({ error: "Öğrenci bulunamadı." }, { status: 404 });
    }
    const { error } = await attendanceOperationsDb().rpc("change_attendance_followup_note", {
      p_actor: profile.id, p_student: studentId, p_note: noteId, p_body: null,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
    for (const path of ["/", "/notlar", "/uyarilar", `/ogrenciler/${studentId}`]) revalidatePath(path);
    return NextResponse.json({ ok: true });
  }

  if(!(await ensureStudent(supabase,organizationId,studentId)))return NextResponse.json({error:"Öğrenci bulunamadı."},{status:404});
  const {data:existing}=await supabase.from("student_notes").select("id").eq("organization_id",organizationId).eq("student_id",studentId).eq("id",noteId).maybeSingle();
  if(!existing)return NextResponse.json({error:"Not bulunamadı."},{status:404});

  await supabase
    .from("student_activity_logs")
    .delete()
    .eq("organization_id", organizationId)
    .eq("student_id", studentId)
    .eq("activity_type", "student_note_reminder")
    .eq("source_type", "student_note")
    .eq("source_id", noteId);

  const { error } = await supabase
    .from("student_notes")
    .delete()
    .eq("organization_id", organizationId)
    .eq("student_id", studentId)
    .eq("id", noteId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase.from("student_timeline_events").insert({
    organization_id: organizationId,
    student_id: studentId,
    event_type: "note_deleted",
    title: "Öğrenci notu silindi",
    created_by: profile.id,
  });

  await hideSharedNoteNotifications(organizationId,studentId,noteId);
  for(const path of ["/veli-mesajlar","/veli-gelisim","/veli-paneli",`/ogrenciler/${studentId}`])revalidatePath(path);
  return NextResponse.json({ ok: true });
}


export async function PUT(request: NextRequest) {
  const profile = await requireProfile([...staffRoles]);
  const organizationId = profile.organization_id;
  const payload = await request.json().catch(() => ({}));
  const studentId = text(payload.student_id, 100);
  const noteId = text(payload.id, 100);
  const reply = text(payload.reply, 3000);
  if (!organizationId || !studentId || !noteId || !reply) {
    return NextResponse.json({ error: "Tamamlama açıklaması zorunludur." }, { status: 400 });
  }
  const supabase = await createClient();
  if (!(await ensureStudent(supabase, organizationId, studentId))) {
    return NextResponse.json({ error: "Öğrenci bulunamadı." }, { status: 404 });
  }
  const { data: note } = await supabase.from("student_notes").select("id")
    .eq("organization_id", organizationId).eq("student_id", studentId).eq("id", noteId).maybeSingle();
  if (!note) return NextResponse.json({ error: "Not bulunamadı." }, { status: 404 });
  const {data: followup} = await supabase.from("alerts").select("id").eq("organization_id",organizationId).eq("source_table","student_notes").eq("source_id",noteId).eq("alert_type","attendance_reminder").maybeSingle();
  if(followup?.id){
    const {data,error}=await attendanceOperationsDb().rpc("complete_attendance_student_followup",{p_actor:profile.id,p_note:noteId,p_reply:reply});
    if(error)return NextResponse.json({error:error.message},{status:error.code==="42501"?403:400});
    for(const path of ["/notlar",`/ogrenciler/${studentId}`,"/yoklama","/"])revalidatePath(path);
    return NextResponse.json({...data,message:"Takip tamamlandı. İşlemi yapan kişi ve sonuç geçmişe kaydedildi."});
  }
  const { data: existing, error: existingError } = await supabase.from("student_timeline_events").select("id,description,created_at,created_by")
    .eq("organization_id", organizationId).eq("student_id", studentId)
    .eq("title", "Öğrenci notu tamamlandı");
  if (existingError) return NextResponse.json({ error: existingError.message }, { status: 500 });
  const previousCompletion = (existing || []).find((row: any) => (row.description || "").startsWith(`SPRINT_NOTE_COMPLETED:${noteId}\n`));
  const completedAt = previousCompletion?.created_at || new Date().toISOString();
  if (previousCompletion) {
    // Retrying a saved completion must also repair its reminder state.
  } else {
  const { error } = await supabase.from("student_timeline_events").insert({
    organization_id: organizationId, student_id: studentId,
    event_type: "note_updated", title: "Öğrenci notu tamamlandı",
    description: `SPRINT_NOTE_COMPLETED:${noteId}\n${reply}`, created_by: profile.id, created_at: completedAt,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  // Profile and student ownership were checked above; scope privileged cleanup to this note.
  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: reminders, error: reminderError } = await admin.from("student_activity_logs").update({ reminder_completed: true, reminder_completed_at:new Date().toISOString(),reminder_completed_by:profile.id })
    .eq("organization_id", organizationId).eq("student_id", studentId)
    .eq("activity_type", "student_note_reminder").eq("source_type", "student_note").eq("source_id", noteId).select("id");
  if (reminderError) return NextResponse.json({ error: reminderError.message }, { status: 500 });
  const sourceIds = [noteId, ...(reminders || []).map((row) => row.id)];
  const { error: notificationError } = await admin.from("system_notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("organization_id", organizationId).eq("student_id", studentId)
    .in("notification_type", ["student_note_reminder","registration_note_reminder"])
    .or(`source_id.in.(${sourceIds.join(",")}),entity_id.eq.${noteId}`);
  if (notificationError) return NextResponse.json({ error: notificationError.message }, { status: 500 });
  let author = {name: profile.full_name || profile.email || "İsim belirtilmemiş", role: profile.role};
  if (previousCompletion?.created_by && previousCompletion.created_by !== profile.id) {
    const {data: person} = await supabase.from("profiles").select("full_name,role").eq("organization_id",organizationId).eq("id",previousCompletion.created_by).maybeSingle();
    author = {name: person?.full_name || "Kullanıcı bilgisi bulunamadı", role: person?.role || ""};
  }
  revalidatePath("/notlar");revalidatePath("/ogrenciler");revalidatePath(`/ogrenciler/${studentId}`);revalidatePath("/bildirimler");
  return NextResponse.json({ ok: true, message: "İşlem tamamlanmıştır.", completion: {
    reply: previousCompletion ? previousCompletion.description.split("\n").slice(1).join("\n") : reply,
    completed_at: completedAt, author,
  } });
}
