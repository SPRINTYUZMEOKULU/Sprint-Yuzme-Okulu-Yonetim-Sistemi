import { sprintAge } from "@/lib/sprint-age";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth/profile";
import { searchOrFilter, searchPattern } from "@/lib/search/case-insensitive";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const profile = await requireProfile([
      "owner",
      "admin",
      "branch_manager",
      "registration_staff",
      "accounting",
      "coach",
    ]);

    const organizationId = profile.organization_id;

    if (!organizationId) {
      return NextResponse.json(
        { results: [], error: "Organizasyon bilgisi bulunamadı." },
        { status: 400 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const query = (searchParams.get("q") || "").trim();

    if (query.length < 2) {
      return NextResponse.json({
        results: [],
      });
    }

    const supabase = await createClient();

    /*
     * =========================================================
     * ÖĞRENCİ ARAMA
     * =========================================================
     */

    const safeQuery = query.normalize("NFC").slice(0, 100)
      .replace(/[%_,()]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (safeQuery.length < 2) return NextResponse.json({ results: [] });

    const words = safeQuery
      .split(" ")
      .filter(Boolean);

    const searchValue = words.join(" ");
    const numeric = /^[+0-9 .-]+$/.test(searchValue) ? searchValue.replace(/\D/g,"") : "";
    const digits = numeric.length>=10 ? numeric.slice(-10) : numeric;
    const phoneFilter = digits.length>=3 ? JSON.stringify(digits.split("").join("[^0-9]*")) : "";
    const filter = (columns:string[]) => [searchOrFilter(columns,searchValue),
      ...columns.filter(c=>phoneFilter && c.endsWith("phone")).map(c=>c+".match."+phoneFilter)].join(",");
    const matches=new Map<string,{name:string;phone:string;message:boolean}>();
    async function linkedStudents(){
      const {data}=await supabase.from("guardians").select("full_name,phone,whatsapp_permission,guardian_students(student_id,receives_messages)")
        .eq("organization_id",organizationId).eq("is_active",true).or(filter(["full_name","phone"])).limit(15);
      for(const guardian of data||[]){
        for(const link of guardian.guardian_students||[]){
          if(!matches.has(link.student_id)) matches.set(link.student_id,{name:guardian.full_name,phone:guardian.phone,
            message:link.receives_messages!==false&&guardian.whatsapp_permission!==false});
        }
      }
      if(!matches.size)return [];
      const result=await supabase.from("students").select("id,first_name,last_name,student_number,birth_date,phone,guardian_phone,guardian_name,email,guardian_email,swimming_level,branch_id,preferred_group_id,status,created_at")
        .eq("organization_id",organizationId).eq("is_deleted",false).in("id",[...matches.keys()].slice(0,45)).limit(15);
      return result.data||[];
    }

    const [{ data: students, error: studentsError }, extra, linked] = await Promise.all([
      supabase
      .from("students")
      .select(`
        id,
        first_name,
        last_name,
        student_number, birth_date,
        phone,
        guardian_phone,
        guardian_name,
        email,
        guardian_email,
        swimming_level,
        branch_id,
        preferred_group_id,
        status,
        created_at
      `)
      .eq("organization_id", organizationId)
      .eq("is_deleted", false)
      .or(filter([
        "first_name", "last_name", "student_number", "phone", "guardian_phone",
        "guardian_name", "email", "guardian_email",
      ]))
      .order("created_at", {
        ascending: false,
      })
      .limit(15),
      words.length >= 2 ? supabase
        .from("students")
        .select(`
          id,
          first_name,
          last_name,
          student_number, birth_date,
          phone,
          guardian_phone,
          guardian_name,
          email,
          guardian_email,
          swimming_level,
          branch_id,
          preferred_group_id,
          status,
          created_at
        `)
        .eq("organization_id", organizationId)
        .eq("is_deleted", false)
        .filter("first_name", "match", searchPattern(words[0]))
        .filter("last_name", "match", searchPattern(words.slice(1).join(" ")))
        .limit(10) : Promise.resolve({data:[]}),
      linkedStudents()
    ]);
    const extraStudents = extra.data || [];
    if (studentsError) {
      console.error(
        "Genel arama öğrenci hatası:",
        studentsError
      );
    }

    /*
     * İki sorgudan gelen öğrencileri tekilleştir.
     */

    const studentMap = new Map<string, any>();

    for (const student of [
      ...(students || []),
      ...extraStudents,
      ...linked,
    ]) {
      studentMap.set(student.id, student);
    }

    const studentList = Array.from(
      studentMap.values()
    ).slice(0, 15);

    /*
     * =========================================================
     * GRUP / ŞUBE BİLGİLERİ
     * =========================================================
     */

    const studentIds = studentList.map(
      (student) => student.id
    );

    const [
      membershipsResult,
      enrollmentsResult,
      groupsResult,
      branchesResult,
    ] = await Promise.all([
      studentIds.length
        ? supabase
            .from("student_group_memberships")
            .select("student_id,group_id,started_at")
            .in("student_id", studentIds)
            .eq("is_active", true)
            .order("started_at", {
              ascending: false,
            })
        : Promise.resolve({
            data: [],
            error: null,
          }),

      studentIds.length
        ? supabase
            .from("student_enrollments")
            .select("student_id,group_id,branch_id,created_at")
            .in("student_id", studentIds)
            .eq("status", "active")
            .order("created_at", {
              ascending: false,
            })
        : Promise.resolve({
            data: [],
            error: null,
          }),

      supabase
        .from("training_groups")
        .select("id,name,branch_id")
        .eq("organization_id", organizationId)
        .eq("is_active", true),

      supabase
        .from("branches")
        .select("id,name")
        .eq("organization_id", organizationId)
        .eq("is_active", true),
    ]);

    /*
     * =========================================================
     * HARİTALAR
     * =========================================================
     */

    const membershipMap = new Map<string, any>();

    for (const membership of
      membershipsResult.data || []) {
      if (
        membership.student_id &&
        !membershipMap.has(membership.student_id)
      ) {
        membershipMap.set(
          membership.student_id,
          membership
        );
      }
    }

    const enrollmentMap = new Map<string, any>();

    for (const enrollment of
      enrollmentsResult.data || []) {
      if (
        enrollment.student_id &&
        !enrollmentMap.has(enrollment.student_id)
      ) {
        enrollmentMap.set(
          enrollment.student_id,
          enrollment
        );
      }
    }

    const groupMap = new Map<string, any>();

    for (const group of groupsResult.data || []) {
      groupMap.set(group.id, group);
    }

    const branchMap = new Map<string, any>();

    for (const branch of branchesResult.data || []) {
      branchMap.set(branch.id, branch);
    }

    /*
     * =========================================================
     * SONUÇLARI HAZIRLA
     * =========================================================
     */

    const results = studentList.map(
      (student) => {
        const membership =
          membershipMap.get(student.id);

        const enrollment =
          enrollmentMap.get(student.id);

        const groupId =
          membership?.group_id ||
          enrollment?.group_id ||
          student.preferred_group_id ||
          null;

        const group = groupId
          ? groupMap.get(groupId)
          : null;

        const branchId =
          group?.branch_id ||
          student.branch_id ||
          enrollment?.branch_id ||
          null;

        const branch = branchId
          ? branchMap.get(branchId)
          : null;

        const fullName = [
          student.first_name,
          student.last_name,
        ]
          .filter(Boolean)
          .join(" ");

        const details = [
          group?.name || null,
          branch?.name || null,
          student.guardian_name
            ? `Veli: ${student.guardian_name}`
            : null,
          student.guardian_phone ||
            student.phone ||
            null,
        ].filter(Boolean);

        return {
          id: student.id,
          matchedGuardian:matches.get(student.id),
          searchDigits:digits.length>=3?digits:"",
          age: sprintAge(student.birth_date),

          type: "student",

          name:
            fullName ||
            "İsimsiz öğrenci",

          subtitle:
            details.join(" · "),

          studentNumber:
            student.student_number || null,

          phone:
            student.phone || null,

          guardianPhone:
            student.guardian_phone || null,

          guardianName:
            student.guardian_name || null,

          email:
            student.email || null,

          guardianEmail:
            student.guardian_email || null,

          swimmingLevel:
            student.swimming_level || null,

          status:
            student.status || null,

          groupName:
            group?.name || null,

          branchName:
            branch?.name || null,

          href:
            `/ogrenciler?ogrenci=${encodeURIComponent(
              student.id
            )}`,
        };
      }
    );

    return NextResponse.json(
      {
        results,
        count: results.length,
        query,
      },
      {
        headers: {
          "Cache-Control":
            "private, no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error(
      "Genel arama API hatası:",
      error
    );

    return NextResponse.json(
      {
        results: [],
        error:
          "Arama işlemi gerçekleştirilemedi.",
      },
      {
        status: 500,
      }
    );
  }
}

