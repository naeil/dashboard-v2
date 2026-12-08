-- 로그인 화면 콘텐츠 관리 (공지/업데이트 목록 + 로그인 배너 이미지)
--
-- 원래 V115로 들어왔으나 같은 날 다른 브랜치의 V115__create_personal_task.sql과
-- 번호가 겹쳐 Flyway가 "Found more than one migration with version 115"로 거부했고,
-- 그 뒤 백엔드 배포가 전부 실패했다. 번호를 V152로 옮긴다.
--
-- 둘 중 어느 쪽이 115로 이미 적용됐는지 알 수 없으므로 전부 있어도 되고 없어도 되게 쓴다.
-- 기존 테이블은 건드리지 않는다.

CREATE TABLE IF NOT EXISTS site_notice (
    id BIGSERIAL PRIMARY KEY,
    company_id BIGINT NOT NULL DEFAULT 1,
    category VARCHAR(20) NOT NULL,
    title VARCHAR(200) NOT NULL,
    content TEXT,
    is_new BOOLEAN NOT NULL DEFAULT TRUE,
    created_by VARCHAR(100),
    created_at TIMESTAMP NOT NULL DEFAULT now(),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_site_notice_company_category
    ON site_notice (company_id, category, created_at);

CREATE TABLE IF NOT EXISTS site_login_banner (
    id BIGSERIAL PRIMARY KEY,
    company_id BIGINT NOT NULL,
    image_data TEXT,
    updated_by VARCHAR(100),
    updated_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_site_login_banner_company
    ON site_login_banner (company_id);

-- 안내 문구는 처음 한 번만 넣는다. 다시 돌려도 중복되지 않는다.
INSERT INTO site_notice (company_id, category, title, content, is_new, created_by)
SELECT 1, 'NOTICE', '로그인 화면이 새롭게 개편되었습니다',
       '공지사항과 업데이트 현황을 로그인 화면에서 바로 확인할 수 있습니다.', TRUE, 'system'
 WHERE NOT EXISTS (SELECT 1 FROM site_notice WHERE company_id = 1 AND category = 'NOTICE');

INSERT INTO site_notice (company_id, category, title, content, is_new, created_by)
SELECT 1, 'UPDATE', '로그인 화면 관리 기능 추가',
       '플랫폼 관리자 페이지에서 배너 이미지, 공지사항, 업데이트 항목을 직접 등록/수정/삭제할 수 있습니다.', TRUE, 'system'
 WHERE NOT EXISTS (SELECT 1 FROM site_notice WHERE company_id = 1 AND category = 'UPDATE');
