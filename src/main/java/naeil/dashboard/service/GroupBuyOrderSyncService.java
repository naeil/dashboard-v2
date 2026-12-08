package naeil.dashboard.service;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import naeil.dashboard.common.api.PlayAutoApiClient;
import naeil.dashboard.common.exception.CustomException;
import naeil.dashboard.common.order.OrderStatusGroups;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 공구 파트너 판매 실적 자동 집계.
 *
 * 공구 상품은 상품명 앞에 판매자 이름이 붙는다. 예: [쩝쩝박사 먹부림 공구] 단백질 ...
 * 파트너마다 매칭 키워드를 저장해 두고, 플레이오토 주문 중 상품명에 그 키워드가 들어간 건을 끌어온다.
 *
 * 수수료는 배송비를 뺀 상품금액 기준으로 계산한다. (pay_amt - ship_cost)
 * 담당자가 직접 넣은 적립 내역(source='MANUAL')은 건드리지 않는다.
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class GroupBuyOrderSyncService {

    private static final Long DEFAULT_COMPANY_ID = 1L;
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final int MAX_RANGE_DAYS = 180;
    private static final int DEFAULT_RANGE_DAYS = 90;

    /** 판매가 끝나 되돌아올 일이 없는 상태. 이 금액만 입금 요청 대상이 된다. */
    private static final Set<String> CONFIRMED_STATUS = Set.of("구매결정", "구매확정", "판매완료");

    private final JdbcTemplate jdbcTemplate;
    private final PlayAutoApiClient playAutoApiClient;
    private final IntegrationSettingService integrationSettingService;

    /** 매칭 키워드가 등록된 모든 파트너를 최근 기간 기준으로 다시 집계한다. 스케줄러가 쓴다. */
    public Map<String, Object> syncAll(int days) {
        List<Map<String, Object>> partners = jdbcTemplate.queryForList(
                "SELECT id, name, match_keyword FROM group_buy_partner "
                        + "WHERE company_id = ? AND match_keyword IS NOT NULL AND match_keyword <> ''",
                DEFAULT_COMPANY_ID);
        if (partners.isEmpty()) {
            return Map.of("partners", 0, "matched", 0, "message", "매칭 키워드가 등록된 파트너가 없습니다.");
        }

        LocalDate to = LocalDate.now(SEOUL);
        LocalDate from = to.minusDays(clampDays(days));
        JsonNode orders = fetchOrders(from, to);
        if (orders == null) {
            return Map.of("partners", partners.size(), "matched", 0, "error", "플레이오토에서 주문을 가져오지 못했습니다.");
        }

        int matched = 0;
        for (Map<String, Object> partner : partners) {
            try {
                matched += applyPartner(((Number) partner.get("id")).longValue(),
                        String.valueOf(partner.get("match_keyword")), orders);
            } catch (Exception e) {
                log.error("공구 파트너 집계 실패. partner={}", partner.get("name"), e);
            }
        }
        log.info("공구 파트너 자동 집계 완료. partners={}, matchedOrders={}", partners.size(), matched);
        return Map.of("partners", partners.size(), "matched", matched,
                "from", from.format(DAY), "to", to.format(DAY));
    }

    /** 파트너 한 명을 지금 바로 다시 집계한다. 화면의 '지금 집계' 버튼이 쓴다. */
    public Map<String, Object> syncPartner(Long partnerId, Integer days) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT id, name, match_keyword FROM group_buy_partner WHERE company_id = ? AND id = ?",
                DEFAULT_COMPANY_ID, partnerId);
        if (rows.isEmpty()) throw new CustomException(404, "파트너를 찾을 수 없습니다.");

        Object raw = rows.get(0).get("match_keyword");
        String keyword = raw == null ? "" : String.valueOf(raw);
        if (keyword.isBlank()) {
            throw new CustomException(400, "매칭 키워드를 먼저 등록해 주세요. 상품명에 들어가는 판매자 이름입니다.");
        }

        LocalDate to = LocalDate.now(SEOUL);
        LocalDate from = to.minusDays(clampDays(days == null ? DEFAULT_RANGE_DAYS : days));
        JsonNode orders = fetchOrders(from, to);
        if (orders == null) throw new CustomException(502, "플레이오토에서 주문을 가져오지 못했습니다.");

        int matched = applyPartner(partnerId, keyword, orders);
        return Map.of("matched", matched, "from", from.format(DAY), "to", to.format(DAY));
    }

    /** 자동 집계로 들어온 주문 원본을 최근 순으로 돌려준다. */
    public List<Map<String, Object>> listOrders(Long partnerId) {
        return jdbcTemplate.queryForList("""
                SELECT uniq, shop_name, shop_sale_name, ord_status, ord_time,
                       pay_amt, ship_cost, goods_amt, bucket, synced_at
                  FROM group_buy_order
                 WHERE partner_id = ?
                 ORDER BY ord_time DESC NULLS LAST
                 LIMIT 300
                """, partnerId);
    }

    private static int clampDays(int days) {
        return Math.max(1, Math.min(days, MAX_RANGE_DAYS));
    }

    private JsonNode fetchOrders(LocalDate from, LocalDate to) {
        IntegrationSettingService.PlayAutoCredentials c =
                integrationSettingService.getValidPlayAutoCredentials(DEFAULT_COMPANY_ID);
        JsonNode root = playAutoApiClient.getOrderList(c.accessToken(), c.apiKey(), from.format(DAY), to.format(DAY));
        if (root == null) return null;
        JsonNode results = root.path("results");
        return results.isArray() ? results : null;
    }

    /** 키워드에 걸린 주문을 저장하고, 그 파트너의 자동 적립 행을 다시 계산한다. */
    @Transactional
    public int applyPartner(Long partnerId, String keyword, JsonNode orders) {
        String needle = normalize(keyword);
        if (needle.isEmpty()) return 0;

        List<Map<String, Object>> hits = new ArrayList<>();
        for (JsonNode node : orders) {
            String saleName = text(node, "shop_sale_name");
            if (saleName == null || !normalize(saleName).contains(needle)) continue;

            String uniq = text(node, "uniq");
            if (uniq == null) continue;

            String status = text(node, "ord_status");
            String bucket = bucket(status);
            if (bucket == null) continue;   // 매출에 들어가지 않는 상태는 저장하지 않는다.

            long payAmt = num(node, "pay_amt");
            long shipCost = num(node, "ship_cost");

            Map<String, Object> row = new LinkedHashMap<>();
            row.put("uniq", uniq);
            row.put("shopName", text(node, "shop_name"));
            row.put("saleName", saleName);
            row.put("status", status);
            row.put("ordTime", parseStamp(text(node, "ord_time")));
            row.put("payAmt", payAmt);
            row.put("shipCost", shipCost);
            row.put("goodsAmt", Math.max(0, payAmt - shipCost));
            row.put("bucket", bucket);
            hits.add(row);
        }

        // 같은 주문이 다른 파트너에게 이미 잡혀 있으면 그대로 둔다. 키워드가 겹쳐도 두 번 계산되지 않는다.
        for (Map<String, Object> row : hits) {
            jdbcTemplate.update("""
                    INSERT INTO group_buy_order (uniq, company_id, partner_id, shop_name, shop_sale_name,
                            ord_status, ord_time, pay_amt, ship_cost, goods_amt, bucket, synced_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
                    ON CONFLICT (uniq) DO UPDATE SET
                        shop_sale_name = EXCLUDED.shop_sale_name,
                        ord_status = EXCLUDED.ord_status,
                        ord_time = EXCLUDED.ord_time,
                        pay_amt = EXCLUDED.pay_amt,
                        ship_cost = EXCLUDED.ship_cost,
                        goods_amt = EXCLUDED.goods_amt,
                        bucket = EXCLUDED.bucket,
                        synced_at = NOW()
                    WHERE group_buy_order.partner_id = EXCLUDED.partner_id
                    """, row.get("uniq"), DEFAULT_COMPANY_ID, partnerId, row.get("shopName"), row.get("saleName"),
                    row.get("status"), row.get("ordTime"), row.get("payAmt"), row.get("shipCost"),
                    row.get("goodsAmt"), row.get("bucket"));
        }

        rebuildCommissions(partnerId);
        jdbcTemplate.update("UPDATE group_buy_partner SET last_synced_at = NOW() WHERE id = ?", partnerId);
        return hits.size();
    }

    /**
     * 자동 적립 행을 다시 만든다. 확정분과 대기분을 한 행씩 둔다.
     * 이미 지급 요청에 묶인 행(payout_id 있음)은 금액이 바뀌면 안 되므로 건드리지 않는다.
     */
    private void rebuildCommissions(Long partnerId) {
        Map<String, Object> partner = jdbcTemplate.queryForMap(
                "SELECT commission_rate FROM group_buy_partner WHERE id = ?", partnerId);
        double rate = ((Number) partner.get("commission_rate")).doubleValue();

        for (String bucket : List.of("CONFIRMED", "PENDING")) {
            Map<String, Object> agg = jdbcTemplate.queryForMap("""
                    SELECT COALESCE(SUM(goods_amt), 0) AS amt, COUNT(*) AS cnt,
                           MIN(ord_time)::date AS first_day, MAX(ord_time)::date AS last_day
                      FROM group_buy_order WHERE partner_id = ? AND bucket = ?
                    """, partnerId, bucket);

            long amount = ((Number) agg.get("amt")).longValue();
            int count = ((Number) agg.get("cnt")).intValue();
            String syncKey = partnerId + ":PLAYAUTO:" + bucket;
            boolean confirmed = "CONFIRMED".equals(bucket);

            if (count == 0) {
                jdbcTemplate.update(
                        "DELETE FROM group_buy_commission WHERE sync_key = ? AND payout_id IS NULL", syncKey);
                continue;
            }

            long commission = Math.round(amount * rate / 100.0);
            jdbcTemplate.update("""
                    INSERT INTO group_buy_commission (partner_id, title, period_start, period_end,
                            order_count, sales_amount, cancel_amount, commission_rate, commission_amount,
                            status, source, sync_key, created_by, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'PLAYAUTO', ?, '자동 집계', NOW(), NOW())
                    ON CONFLICT (sync_key) DO UPDATE SET
                        period_start = EXCLUDED.period_start,
                        period_end = EXCLUDED.period_end,
                        order_count = EXCLUDED.order_count,
                        sales_amount = EXCLUDED.sales_amount,
                        commission_rate = EXCLUDED.commission_rate,
                        commission_amount = EXCLUDED.commission_amount,
                        updated_at = NOW()
                    WHERE group_buy_commission.payout_id IS NULL
                    """,
                    partnerId,
                    "공동구매 판매분 (" + (confirmed ? "구매확정" : "확정 대기") + ")",
                    agg.get("first_day"), agg.get("last_day"), count, amount, rate, commission,
                    confirmed ? "CONFIRMED" : "PENDING", syncKey);
        }
    }

    /**
     * 주문 상태를 집계 구분으로 바꾼다.
     * null을 돌려주면 저장하지 않는다. (매출에 들어가지 않는 상태)
     */
    private static String bucket(String status) {
        if (status == null) return null;
        if (OrderStatusGroups.isCompletedReversalStatus(status)) return "CANCELLED";
        if (CONFIRMED_STATUS.contains(status)) return "CONFIRMED";
        if (OrderStatusGroups.isRevenueIncludedStatus(status)) return "PENDING";
        return null;
    }

    /** 띄어쓰기와 대소문자 차이로 매칭이 빗나가지 않게 한다. */
    private static String normalize(String value) {
        return value == null ? "" : value.replaceAll("\\s+", "").toLowerCase();
    }

    private static OffsetDateTime parseStamp(String value) {
        if (value == null || value.startsWith("0000-00-00")) return null;
        try {
            return LocalDateTime.parse(value, STAMP).atZone(SEOUL).toOffsetDateTime();
        } catch (Exception e) {
            return null;
        }
    }

    private static String text(JsonNode node, String field) {
        JsonNode v = node.path(field);
        if (v.isMissingNode() || v.isNull()) return null;
        String s = v.asText().trim();
        return s.isEmpty() ? null : s;
    }

    private static long num(JsonNode node, String field) {
        JsonNode v = node.path(field);
        if (v.isMissingNode() || v.isNull()) return 0;
        try {
            String s = v.asText().replaceAll("[^0-9.-]", "");
            return s.isEmpty() ? 0 : Math.round(Double.parseDouble(s));
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
