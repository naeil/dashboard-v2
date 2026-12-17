-- 일정 · 회의 관리를 전 직원이 쓰게 열면서 공개 범위를 붙인다.
-- visibility: ALL(전사 공개, 기본) / EXEC(대표·관리자만)
-- created_by 에는 로그인 아이디를, created_by_name 에는 표시 이름을 넣는다.
-- 본인이 만든 일정만 고칠 수 있게 하려면 아이디가 있어야 한다.

ALTER TABLE schedule_entry
    ADD COLUMN IF NOT EXISTS visibility VARCHAR(10) NOT NULL DEFAULT 'ALL';

ALTER TABLE schedule_entry
    ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(100);

ALTER TABLE meeting_note
    ADD COLUMN IF NOT EXISTS visibility VARCHAR(10) NOT NULL DEFAULT 'ALL';

ALTER TABLE meeting_note
    ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(100);

CREATE INDEX IF NOT EXISTS idx_schedule_entry_company_visibility
    ON schedule_entry (company_id, visibility, schedule_date);
