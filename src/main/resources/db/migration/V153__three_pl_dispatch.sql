-- V153: 3PL 출고 자동화 (Phase 1)
-- 플레이오토에서 당일 주문을 끌어와 창고(단백깡/냉동/상온)로 나누고 3PL 출고 엑셀을 만든다.
-- 네이버 N배송과 올리브영은 우리 3PL을 거치지 않으므로 대상에서 뺀다.

-- 품목 보관구분 마스터. 분류 1순위로 쓰고, 화면에서 직접 편집한다.
-- 여기에 없는 품목도 키워드 규칙으로 잡히지만, 등록해 두면 정확해진다.
CREATE TABLE IF NOT EXISTS product_storage_zone (
    id         BIGSERIAL PRIMARY KEY,
    company_id BIGINT       NOT NULL DEFAULT 1,
    item_name  VARCHAR(255) NOT NULL,              -- 품목명(또는 키워드)
    zone       VARCHAR(20)  NOT NULL,              -- 단백깡 / 냉동 / 상온
    created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (company_id, item_name)
);

COMMENT ON TABLE  product_storage_zone IS '품목별 보관구분. 3PL 출고 파일을 창고별 시트로 나눌 때 쓴다.';
COMMENT ON COLUMN product_storage_zone.item_name IS '품목명 전체 또는 일부. 주문 품목명과 양방향 부분일치로 매칭한다.';
COMMENT ON COLUMN product_storage_zone.zone IS '단백깡 / 냉동 / 상온. 이 셋이 아니면 확인필요로 떨어진다.';

-- 3PL 출고 이력. 현황판과 재발송에 쓴다.
CREATE TABLE IF NOT EXISTS three_pl_dispatch (
    id                  BIGSERIAL PRIMARY KEY,
    company_id          BIGINT      NOT NULL DEFAULT 1,
    dispatch_date       DATE        NOT NULL,
    total_cnt           INT         NOT NULL DEFAULT 0,  -- 수집한 주문 행
    danbaek_cnt         INT         NOT NULL DEFAULT 0,
    cold_cnt            INT         NOT NULL DEFAULT 0,
    room_cnt            INT         NOT NULL DEFAULT 0,
    check_cnt           INT         NOT NULL DEFAULT 0,  -- 사람이 봐야 하는 행
    excluded_naver      INT         NOT NULL DEFAULT 0,
    excluded_oliveyoung INT         NOT NULL DEFAULT 0,
    file_name           TEXT,
    file_bytes          BYTEA,                           -- 생성한 엑셀 원본. 다시 받을 수 있게 들고 있는다.
    check_rows          TEXT,                            -- 확인필요 목록(JSON). 현황판에서 보여준다.
    top_products        TEXT,                            -- 제품별 수량(JSON). 그래프용.
    email_sent_at       TIMESTAMPTZ,                     -- Phase 2
    status              VARCHAR(20) NOT NULL DEFAULT 'GENERATED',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE three_pl_dispatch IS '3PL 출고 파일 생성 이력. 하루에 여러 번 만들 수 있고, 현황판은 가장 최근 것을 본다.';

CREATE INDEX IF NOT EXISTS idx_three_pl_dispatch_date
    ON three_pl_dispatch (company_id, dispatch_date DESC, id DESC);

-- 시드: 품목목록 보관구분표 19건
INSERT INTO product_storage_zone (company_id, item_name, zone) VALUES
    (1, '단백깡 새우갈릭깡',      '단백깡'),
    (1, '단백깡 알싸고추깡',      '단백깡'),
    (1, '단백깡 야채포테이토깡',  '단백깡'),
    (1, '단백퐁',                 '단백깡'),
    (1, '프리하닭 통살 매콤양념', '냉동'),
    (1, '프리하닭 통살 블랙페퍼', '냉동'),
    (1, '프리하닭 큐브오리지널',  '냉동'),
    (1, '프리하닭 통살 오리지널', '냉동'),
    (1, '국민 치즈돈까스',        '냉동'),
    (1, '슬라이스삼겹살 500g',    '냉동'),
    (1, '벌집삼겹살 500g',        '냉동'),
    (1, '통삼겹살 수육용 1kg',    '냉동'),
    (1, '대패삼겹살 500g',        '냉동'),
    (1, '돈목살 구이용 500g',     '냉동'),
    (1, '돈목살 볶음용 500g',     '냉동'),
    (1, '돈목살 큐브 500g',       '냉동'),
    (1, '돈목전지 500g',          '냉동'),
    (1, '프리당 생생효소',        '상온'),
    (1, '어프리데이 논알콜맥주',  '상온')
ON CONFLICT (company_id, item_name) DO NOTHING;
