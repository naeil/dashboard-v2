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
        LocalDate from = to.minusDays(Math.max(1, Math.min(days, MAX_RANGE_DAYS)));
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

    /**
     * 파트너 한 명을 지금 바로 다시 집계한다. 화면의 '지금 집계' 버튼이 쓴다.
     * 조회 기간을 직접 넘길 수 있다. 비워 두면 최근 90일을 본다.
     */
    public Map<String, Object> syncPartner(Long partnerId, LocalDate fromDate, LocalDate toDate) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT id, name, match_keyword FROM group_buy_partner WHERE company_id = ? AND id = ?",
                DEFAULT_COMPANY_ID, partnerId);
        if (rows.isEmpty()) throw new CustomException(404, "파트너를 찾을 수 없습니다.");

        Object raw = rows.get(0).get("match_keyword");
        String keyword = raw == null ? "" : String.valueOf(raw);
        if (keyword.isBlank()) {
            throw new CustomException(400, "매칭 키워드를 먼저 등록해 주세요. 상품명에 들어가는 판매자 이름입니다.");
        }

        LocalDate today = LocalDate.now(SEOUL);
        LocalDate to = toDate == null ? today : toDate;
        LocalDate from = fromDate == null ? to.minusDays(DEFAULT_RANGE_DAYS) : fromDate;
        if (from.isAfter(to)) throw new CustomException(400, "시작일이 마감일보다 뒤입니다.");
        if (to.isAfter(today)) to = today;
        if (from.plusDays(MAX_RANGE_DAYS).isBefore(to)) {
            throw new CustomException(400, "한 번에 조회할 수 있는 기간은 " + MAX_RANGE_DAYS + "일까지입니다.");
        }

        JsonNode orders = fetchOrders(from, to);
        if (orders == null) throw new CustomException(502, "플레이오토에서 주문을 가져오지 못했습니다.");

        int matched = applyPartner(partnerId, keyword, orders);
        return Map.of("matched", matched, "from", from.format(DAY), "to", to.format(DAY));
    }

    /** 자동 집계로 들어온 주문 원본. 기간을 주면 그 기간만 본다. */
    public List<Map<String, Object>> listOrders(Long partnerId, LocalDate from, LocalDate to) {
        StringBuilder sql = new StringBuilder("""
                SELECT uniq, shop_name, shop_sale_name, ord_status, ord_time,
                       pay_amt, ship_cost, goods_amt, bucket, synced_at
                  FROM group_buy_order
                 WHERE partner_id = ?
                """);
        List<Object> args = new ArrayList<>();
        args.add(partnerId);
        if (from != null) {
            sql.append(" AND ord_time >= ?");
            args.add(from.atStartOfDay(SEOUL).toOffsetDateTime());
        }
        if (to != null) {
            sql.append(" AND ord_time < ?");
            args.add(to.plusDays(1).atStartOfDay(SEOUL).toOffsetDateTime());
        }
        sql.append(" ORDER BY ord_time DESC NULLS LAST LIMIT 500");
        return jdbcTemplate.queryForList(sql.toString(), args.toArray());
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
            long goodsAmt = Math.max(0, payAmt - shipCost);

            // 0원 주문은 샘플 발송이다. (예: "올리브숲 단백깡 샘플")
            // 매출도 적립도 0인데 주문 건수만 늘려서 집계를 헷갈리게 하므로 빼 둔다.
            if (goodsAmt <= 0) continue;

            Map<String, Object> row = new LinkedHashMap<>();
            row.put("uniq", uniq);
            row.put("shopName", text(node, "shop_name"));
            row.put("saleName", saleName);
            row.put("status", status);
            row.put("ordTime", parseStamp(text(node, "ord_time")));
            row.put("payAmt", payAmt);
            row.put("shipCost", shipCost);
            row.put("goodsAmt", goodsAmt);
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

        // 예전에 저장돼 있던 0원 샘플 주문을 치운다. 새로 받는 건은 위에서 이미 걸러진다.
        jdbcTemplate.update("DELETE FROM group_buy_order WHERE partner_id = ? AND goods_amt <= 0", partnerId);

        rebuildCommissions(partnerId);
        jdbcTemplate.update("UPDATE group_buy_partner SET last_synced_at = NOW() WHERE id = ?", partnerId);
        return hits.size();
    }

    /**
     * 자동 적립 행을 다시 만든다. 월 단위로, 확정분과 대기분을 나눠 한 행씩 둔다.
     *
     * 월별로 쪼개는 이유: 한 줄에 전 기간을 합쳐 두면 "이 금액이 언제 판 건지" 확인할 수 없다.
     * 파트너 화면에도 "2026년 11월분 / 12월분"으로 보이고, 날짜로 대조할 수 있다.
     *
     * 이미 지급 요청에 묶인 행(payout_id 있음)은 금액이 바뀌면 안 되므로 건드리지 않는다.
     */
    private void rebuildCommissions(Long partnerId) {
        Map<String, Object> partner = jdbcTemplate.queryForMap(
                "SELECT commission_rate FROM group_buy_partner WHERE id = ?", partnerId);
        double rate = ((Number) partner.get("commission_rate")).doubleValue();

        // 월 × 구분별로 묶는다. ord_time이 없는 주문은 집계에서 뺀다. (기간을 확인할 수 없는 건)
        List<Map<String, Object>> groups = jdbcTemplate.queryForList("""
                SELECT TO_CHAR(ord_time AT TIME ZONE 'Asia/Seoul', 'YYYY-MM') AS ym,
                       bucket,
                       COALESCE(SUM(goods_amt), 0) AS amt,
                       COUNT(*) AS cnt,
                       MIN(ord_time AT TIME ZONE 'Asia/Seoul')::date AS first_day,
                       MAX(ord_time AT TIME ZONE 'Asia/Seoul')::date AS last_day
                  FROM group_buy_order
                 WHERE partner_id = ? AND bucket IN ('CONFIRMED', 'PENDING') AND ord_time IS NOT NULL
                 GROUP BY 1, 2
                """, partnerId);

        // 이번에 다시 만든 키만 남기고, 주문이 사라진 지난 행은 지운다.
        List<String> keptKeys = new ArrayList<>();

        for (Map<String, Object> g : groups) {
            String ym = String.valueOf(g.get("ym"));
            String bucket = String.valueOf(g.get("bucket"));
            boolean confirmed = "CONFIRMED".equals(bucket);
            long amount = ((Number) g.get("amt")).longValue();
            int count = ((Number) g.get("cnt")).intValue();
            String syncKey = partnerId + ":PLAYAUTO:" + bucket + ":" + ym;
            keptKeys.add(syncKey);

            long commission = Math.round(amount * rate / 100.0);
            String title = ym.substring(0, 4) + "년 " + Integer.parseInt(ym.substring(5)) + "월 공동구매 판매분 ("
                    + (confirmed ? "구매확정" : "확정 대기") + ")";

            jdbcTemplate.update("""
                    INSERT INTO group_buy_commission (partner_id, title, period_start, period_end,
                            order_count, sales_amount, cancel_amount, commission_rate, commission_amount,
                            status, source, sync_key, created_by, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'PLAYAUTO', ?, '자동 집계', NOW(), NOW())
                    ON CONFLICT (sync_key) WHERE sync_key IS NOT NULL DO UPDATE SET
                        title = EXCLUDED.title,
                        period_start = EXCLUDED.period_start,
                        period_end = EXCLUDED.period_end,
                        order_count = EXCLUDED.order_count,
                        sales_amount = EXCLUDED.sales_amount,
                        commission_rate = EXCLUDED.commission_rate,
                        commission_amount = EXCLUDED.commission_amount,
                        updated_at = NOW()
                    WHERE group_buy_commission.payout_id IS NULL
                    """,
                    partnerId, title, g.get("first_day"), g.get("last_day"), count, amount, rate, commission,
                    confirmed ? "CONFIRMED" : "PENDING", syncKey);
        }

        // 주문이 전부 취소되어 빈 달이 된 자동 집계 행은 치운다. 지급에 묶인 행은 남긴다.
        if (keptKeys.isEmpty()) {
            jdbcTemplate.update(
                    "DELETE FROM group_buy_commission WHERE partner_id = ? AND source = 'PLAYAUTO' AND payout_id IS NULL",
                    partnerId);
        } else {
            String holes = String.join(",", keptKeys.stream().map(k -> "?").toList());
            List<Object> args = new ArrayList<>();
            args.add(partnerId);
            args.addAll(keptKeys);
            jdbcTemplate.update(
                    "DELETE FROM group_buy_commission WHERE partner_id = ? AND source = 'PLAYAUTO' "
                            + "AND payout_id IS NULL AND sync_key NOT IN (" + holes + ")",
                    args.toArray());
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
