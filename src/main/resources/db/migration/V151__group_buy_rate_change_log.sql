-- 수수료율은 돈과 직결되므로 누가 언제 몇 %에서 몇 %로 바꿨는지 남긴다.
-- 파트너와 금액이 어긋났을 때 근거가 된다.
CREATE TABLE IF NOT EXISTS group_buy_rate_change_log (
    id          BIGSERIAL PRIMARY KEY,
    company_id  BIGINT NOT NULL DEFAULT 1,
    partner_id  BIGINT NOT NULL REFERENCES group_buy_partner(id) ON DELETE CASCADE,
    old_rate    NUMERIC(5,2),
    new_rate    NUMERIC(5,2) NOT NULL,
    changed_by  VARCHAR(120),
    changed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_group_buy_rate_log_partner
    ON group_buy_rate_change_log(partner_id, changed_at DESC);
