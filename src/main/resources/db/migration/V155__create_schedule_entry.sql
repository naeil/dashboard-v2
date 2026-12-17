-- 일정 · 회의 관리
-- 대표 발언 / 회의 내용을 근거로 일정을 쌓고 추적한다.
-- 기존 테이블은 건드리지 않는 추가 전용 마이그레이션.

CREATE TABLE IF NOT EXISTS meeting_note (
    id BIGSERIAL PRIMARY KEY,
    company_id BIGINT NOT NULL,
    meeting_date DATE NOT NULL,
    start_time TIME,
    title VARCHAR(300) NOT NULL,
    attendees VARCHAR(500),
    summary TEXT,
    content TEXT,
    decisions TEXT,
    source VARCHAR(20) NOT NULL DEFAULT 'MANUAL',
    created_by VARCHAR(100),
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meeting_note_company_date
    ON meeting_note (company_id, meeting_date DESC);

CREATE TABLE IF NOT EXISTS schedule_entry (
    id BIGSERIAL PRIMARY KEY,
    company_id BIGINT NOT NULL,
    schedule_date DATE NOT NULL,
    start_time TIME,
    end_time TIME,
    title VARCHAR(300) NOT NULL,
    detail VARCHAR(2000),
    category VARCHAR(30) NOT NULL DEFAULT 'ETC',
    status VARCHAR(20) NOT NULL DEFAULT 'PLANNED',
    owner VARCHAR(100),
    counterpart VARCHAR(200),
    location VARCHAR(200),
    source VARCHAR(20) NOT NULL DEFAULT 'MANUAL',
    source_quote VARCHAR(1000),
    meeting_note_id BIGINT,
    done_at TIMESTAMP,
    created_by VARCHAR(100),
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_schedule_entry_company_date
    ON schedule_entry (company_id, schedule_date, start_time);

CREATE INDEX IF NOT EXISTS idx_schedule_entry_company_status
    ON schedule_entry (company_id, status, schedule_date);

CREATE INDEX IF NOT EXISTS idx_schedule_entry_meeting_note
    ON schedule_entry (meeting_note_id);
