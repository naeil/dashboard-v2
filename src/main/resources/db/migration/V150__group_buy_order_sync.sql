-- V150: 공구 파트너 판매 실적 자동 집계
-- 플레이오토 주문의 상품명에 판매자 이름이 들어간다. 예: [쩝쩝박사 먹부림 공구] 단백질 ...
-- 파트너마다 매칭 키워드를 저장해 두고, 그 키워드가 들어간 주문을 끌어와 집계한다.

ALTER TABLE group_buy_partner ADD COLUMN IF NOT EXISTS match_keyword VARCHAR(100);
ALTER TABLE group_buy_partner ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;

COMMENT ON COLUMN group_buy_partner.match_keyword IS '플레이오토 상품명에서 이 파트너를 찾을 키워드. 예: 쩝쩝박사 먹부림';

-- 매칭된 주문 원본. 집계가 맞는지 추적할 수 있어야 하므로 건별로 남긴다.
CREATE TABLE IF NOT EXISTS group_buy_order (
    uniq           VARCHAR(120) PRIMARY KEY,          -- 플레이오토 주문 고유키
    company_id     BIGINT NOT NULL DEFAULT 1,
    partner_id     BIGINT NOT NULL REFERENCES group_buy_partner(id) ON DELETE CASCADE,
    shop_name      VARCHAR(120),
    shop_sale_name VARCHAR(500),
    ord_status     VARCHAR(50),
    ord_time       TIMESTAMPTZ,
    pay_amt        BIGINT NOT NULL DEFAULT 0,         -- 결제금액(배송비 포함)
    ship_cost      BIGINT NOT NULL DEFAULT 0,
    goods_amt      BIGINT NOT NULL DEFAULT 0,         -- pay_amt - ship_cost
    bucket         VARCHAR(20) NOT NULL,              -- CONFIRMED / PENDING / CANCELLED
    synced_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_group_buy_order_partner ON group_buy_order(partner_id, ord_time);
CREATE INDEX IF NOT EXISTS idx_group_buy_order_bucket ON group_buy_order(partner_id, bucket);

-- 자동 집계로 만들어지는 적립 행은 다시 계산될 때 갱신되어야 한다.
ALTER TABLE group_buy_commission ADD COLUMN IF NOT EXISTS sync_key VARCHAR(160);
CREATE UNIQUE INDEX IF NOT EXISTS uq_group_buy_commission_sync
    ON group_buy_commission(sync_key) WHERE sync_key IS NOT NULL;
