-- V149: 공구 파트너 정산 — 파트너(인플루언서) 단위 적립금, 전용 조회 링크, 입금 요청
-- 1단계는 담당자가 판매 실적을 직접 입력한다. 2단계에서 쿠폰코드 자동 집계로 바꾼다.

CREATE TABLE IF NOT EXISTS group_buy_partner (
    id               BIGSERIAL PRIMARY KEY,
    company_id       BIGINT NOT NULL DEFAULT 1,
    name             VARCHAR(200) NOT NULL,              -- 인플루언서·채널명
    channel          VARCHAR(40),                        -- 인스타그램/유튜브/블로그/카페/기타
    contact          VARCHAR(200),                       -- 이메일 또는 연락 수단
    owner_name       VARCHAR(100),                       -- 우리 담당자
    commission_rate  NUMERIC(5,2) NOT NULL DEFAULT 15,   -- 기본 수수료율(%)
    payout_threshold INTEGER NOT NULL DEFAULT 50000,     -- 입금 요청 가능 최소 적립금
    access_token     VARCHAR(64) NOT NULL,               -- 전용 조회 링크 토큰
    token_enabled    BOOLEAN NOT NULL DEFAULT TRUE,      -- 끄면 링크가 막힌다
    memo             TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_group_buy_partner_token ON group_buy_partner(access_token);
CREATE INDEX IF NOT EXISTS idx_group_buy_partner_company ON group_buy_partner(company_id);

-- 적립 내역. 공구 한 건 = 한 행이 기본이고, 확정/대기를 나눠 담을 수도 있다.
CREATE TABLE IF NOT EXISTS group_buy_commission (
    id                BIGSERIAL PRIMARY KEY,
    partner_id        BIGINT NOT NULL REFERENCES group_buy_partner(id) ON DELETE CASCADE,
    deal_id           BIGINT REFERENCES group_buy_deal(id) ON DELETE SET NULL,
    title             VARCHAR(200),                      -- 파트너 화면에 보이는 공구 이름
    period_start      DATE,
    period_end        DATE,
    order_count       INTEGER NOT NULL DEFAULT 0,
    sales_amount      BIGINT NOT NULL DEFAULT 0,         -- 배송비 제외 상품 판매금액
    cancel_amount     BIGINT NOT NULL DEFAULT 0,
    commission_rate   NUMERIC(5,2) NOT NULL,
    commission_amount BIGINT NOT NULL DEFAULT 0,
    status            VARCHAR(20) NOT NULL DEFAULT 'PENDING', -- PENDING(구매확정 전)/CONFIRMED(확정)/PAID(지급됨)
    payout_id         BIGINT,                            -- 지급에 묶이면 기록
    memo              TEXT,
    source            VARCHAR(20) NOT NULL DEFAULT 'MANUAL',  -- MANUAL/COUPON(2단계 자동 집계)
    created_by        VARCHAR(100),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_group_buy_commission_partner ON group_buy_commission(partner_id, status);
CREATE INDEX IF NOT EXISTS idx_group_buy_commission_payout ON group_buy_commission(payout_id);

-- 입금 요청. 파트너가 전용 링크에서 누르면 여기에 쌓이고 지출결의서가 만들어진다.
CREATE TABLE IF NOT EXISTS group_buy_payout (
    id                 BIGSERIAL PRIMARY KEY,
    company_id         BIGINT NOT NULL DEFAULT 1,
    partner_id         BIGINT NOT NULL REFERENCES group_buy_partner(id) ON DELETE CASCADE,
    gross_amount       BIGINT NOT NULL,                  -- 수수료 합계(세전)
    withholding_tax    BIGINT NOT NULL DEFAULT 0,        -- 원천징수 3.3%
    net_amount         BIGINT NOT NULL,                  -- 실지급액
    status             VARCHAR(20) NOT NULL DEFAULT 'REQUESTED', -- REQUESTED/APPROVED/PAID/REJECTED
    payment_request_id BIGINT,                           -- executive_payment_request.id
    requested_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    handled_by         VARCHAR(100),
    handled_at         TIMESTAMPTZ,
    note               TEXT
);
CREATE INDEX IF NOT EXISTS idx_group_buy_payout_partner ON group_buy_payout(partner_id, status);

-- 공구 건을 파트너와 쿠폰코드에 연결한다 (2단계 자동 집계에서 사용)
ALTER TABLE group_buy_deal ADD COLUMN IF NOT EXISTS partner_id  BIGINT;
ALTER TABLE group_buy_deal ADD COLUMN IF NOT EXISTS coupon_code VARCHAR(80);
CREATE INDEX IF NOT EXISTS idx_group_buy_deal_coupon ON group_buy_deal(company_id, coupon_code);
