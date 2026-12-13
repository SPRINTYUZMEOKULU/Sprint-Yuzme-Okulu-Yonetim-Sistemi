import type { SupabaseClient } from "@supabase/supabase-js";

type PublishedOperationPlan = { lane_label: string | null };

// An unpublished plan is a normal empty result. Keep the default array
// response so PostgREST does not produce 406 for that case on an RPC POST.
export async function loadPublishedOperationPlan(
  supabase: Pick<SupabaseClient, "rpc">,
  scheduleId: string,
  lessonDate: string,
): Promise<PublishedOperationPlan | null | undefined> {
  const { data, error } = await supabase.rpc("get_published_operation_plan", {
    p_schedule_id: scheduleId,
    p_lesson_date: lessonDate,
  }).limit(2);
  if (error || !Array.isArray(data) || data.length > 1) return undefined;
  if (data.length === 0) return null;
  const row = data[0] as PublishedOperationPlan | null;
  if (!row || (row.lane_label !== null && typeof row.lane_label !== "string")) return undefined;
  return { lane_label: row.lane_label };
}
