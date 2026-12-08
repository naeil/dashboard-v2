-- 개인 업무 보드 (수신함 / 오늘 / 대기 / 완료)
-- 같은 번호를 쓰던 site_notice 마이그레이션은 V152로 옮겼다.
-- 어느 쪽이 115로 이미 적용됐는지 알 수 없으므로 있어도 되고 없어도 되게 쓴다.

CREATE TABLE IF NOT EXISTS personal_task (
    id BIGSERIAL PRIMARY KEY,
    company_id BIGINT NOT NULL,
    category VARCHAR(20) NOT NULL DEFAULT 'INBOX',
    content VARCHAR(500) NOT NULL,
    memo VARCHAR(500),
    position INTEGER NOT NULL DEFAULT 0,
    created_by VARCHAR(100),
    done_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_personal_task_company_category
    ON personal_task (company_id, category, position);
