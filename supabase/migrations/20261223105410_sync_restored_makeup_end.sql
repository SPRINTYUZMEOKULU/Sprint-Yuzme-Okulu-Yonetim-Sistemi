create trigger sync_restored_makeup_end
after update of status on public.student_compensation_lessons
for each row when (old.enrollment_id = new.enrollment_id and old.status = 'cancelled' and new.status = 'planned')
execute function public.sync_moved_makeup_end();
