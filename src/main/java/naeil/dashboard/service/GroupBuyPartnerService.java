package naeil.dashboard.service;

import java.security.SecureRandom;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import naeil.dashboard.common.exception.CustomException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 공구 파트너 정산 — 인플루언서 1명 단위로 적립금을 쌓고, 전용 링크에서 입금을 요청받는다.
 *
 * 1단계(현재): 담당자가 공구별 판매 실적을 직접 입력한다.
 * 2단계(예정): 공구에 지정한 쿠폰코드로 주문을 매칭해 자동 집계한다.
 *
 * 전용 링크는 로그인 없이 열리므로, 토큰으로 찾은 파트너 본인의 데이터만 응답한다.
 * 계좌·주민번호 같은 민감 정보는 이 경로로 받지도, 내보내지도 않는다.
 */
@Service
@RequiredArgsConstructor
public class GroupBuyPartnerService {

    private static final Set<String> COMMISSION_STATUSES = Set.of("PENDING", "CONFIRMED", "PAID");
    private static final Set<String> PAYOUT_STATUSES = Set.of("REQUESTED", "APPROVED", "PAID", "REJECTED");
    private static final SecureRandom RANDOM = new SecureRandom();

    private final JdbcTemplate jdbcTemplate;

    // ── 내부용: 파트너 ────────────────────────────────────────────────

    public List<Map<String, Object>> listPartners(Long companyId) {
        return jdbcTemplate.queryForList("""
                SELECT p.id, p.name, p.channel, p.contact, p.owner_name, p.commission_rate,
                       p.payout_threshold, p.access_token, p.token_enabled, p.memo,
                       p.match_keyword, p.last_synced_at,
                       COALESCE(c.confirmed, 0) AS confirmed_amount,
                       COALESCE(c.pending, 0)   AS pending_amount,
                       COALESCE(c.sales, 0)     AS sales_amount,
                       COALESCE(c.orders, 0)    AS order_count,
                       COALESCE(r.requested, 0) AS requested_count
                  FROM group_buy_partner p
                  LEFT JOIN (
                        SELECT partner_id,
                               SUM(CASE WHEN status = 'CONFIRMED' THEN commission_amount ELSE 0 END) AS confirmed,
                               SUM(CASE WHEN status = 'PENDING'   THEN commission_amount ELSE 0 END) AS pending,
                               SUM(sales_amount - cancel_amount) AS sales,
                               SUM(order_count) AS orders
                          FROM group_buy_commission GROUP BY partner_id
                  ) c ON c.partner_id = p.id
                  LEFT JOIN (
                        SELECT partner_id, COUNT(*) AS requested
                          FROM group_buy_payout WHERE status = 'REQUESTED' GROUP BY partner_id
                  ) r ON r.partner_id = p.id
                 WHERE p.company_id = ?
                 ORDER BY p.created_at DESC
                """, companyId);
    }

    @Transactional
    public Map<String, Object> createPartner(Long companyId, Map<String, Object> body) {
        String name = text(body.get("name"));
        if (name == null) throw new CustomException(400, "파트너 이름을 입력해 주세요.");
        Long id = jdbcTemplate.queryForObject("""
                INSERT INTO group_buy_partner (company_id, name, channel, contact, owner_name,
                                               commission_rate, payout_threshold, access_token, memo,
                                               match_keyword)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
                """, Long.class, companyId, name, text(body.get("channel")), text(body.get("contact")),
                text(body.get("ownerName")), rate(body.get("commissionRate"), 15),
                intOr(body.get("payoutThreshold"), 50000), newToken(), text(body.get("memo")),
                text(body.get("matchKeyword")));
        return getPartner(companyId, id);
    }

    /**
     * 파트너 정보 수정.
     *
     * 수수료율은 돈과 직결되므로 대표·관리자만 바꿀 수 있고, 바꾼 기록을 남긴다.
     * 외부 파트너 전용 페이지에는 수정 경로가 아예 없다.
     */
    @Transactional
    public Map<String, Object> updatePartner(Long companyId, Long id, Map<String, Object> body, String actorRole,
                                             String actorName) {
        Map<String, Object> before = getPartner(companyId, id);

        Double newRate = body.get("commissionRate") == null ? null : rate(body.get("commissionRate"), 15);
        double oldRate = ((Number) before.get("commission_rate")).doubleValue();
        boolean rateChanged = newRate != null && Math.abs(newRate - oldRate) > 0.0001;

        if (rateChanged && !canEditRate(actorRole)) {
            throw new CustomException(403, "수수료율은 대표·관리자만 바꿀 수 있습니다. 담당자에게 요청해 주세요.");
        }

        // 보낸 항목만 바꾼다. 링크 켜고 끄기처럼 한 항목만 보내는 호출이 다른 값을 지우면 안 된다.
        List<String> sets = new ArrayList<>();
        List<Object> args = new ArrayList<>();
        if (body.containsKey("name")) {
            String name = text(body.get("name"));
            if (name == null) throw new CustomException(400, "파트너 이름은 비울 수 없습니다.");
            sets.add("name = ?"); args.add(name);
        }
        if (body.containsKey("channel")) { sets.add("channel = ?"); args.add(text(body.get("channel"))); }
        if (body.containsKey("contact")) { sets.add("contact = ?"); args.add(text(body.get("contact"))); }
        if (body.containsKey("ownerName")) { sets.add("owner_name = ?"); args.add(text(body.get("ownerName"))); }
        if (body.containsKey("memo")) { sets.add("memo = ?"); args.add(text(body.get("memo"))); }
        if (body.containsKey("matchKeyword")) { sets.add("match_keyword = ?"); args.add(text(body.get("matchKeyword"))); }
        if (newRate != null) { sets.add("commission_rate = ?"); args.add(newRate); }
        if (body.get("payoutThreshold") != null) {
            sets.add("payout_threshold = ?"); args.add(intOr(body.get("payoutThreshold"), 50000));
        }
        if (body.get("tokenEnabled") != null) {
            sets.add("token_enabled = ?"); args.add(Boolean.valueOf(String.valueOf(body.get("tokenEnabled"))));
        }
        if (sets.isEmpty()) return before;

        sets.add("updated_at = NOW()");
        args.add(companyId);
        args.add(id);
        jdbcTemplate.update("UPDATE group_buy_partner SET " + String.join(", ", sets)
                + " WHERE company_id = ? AND id = ?", args.toArray());

        if (rateChanged) {
            jdbcTemplate.update("""
                    INSERT INTO group_buy_rate_change_log (company_id, partner_id, old_rate, new_rate, changed_by)
                    VALUES (?, ?, ?, ?, ?)
                    """, companyId, id, oldRate, newRate, actorName);
            // 수수료율이 바뀌면 아직 지급되지 않은 자동 집계 금액을 새 비율로 다시 계산한다.
            jdbcTemplate.update("""
                    UPDATE group_buy_commission
                       SET commission_rate = ?,
                           commission_amount = ROUND((sales_amount - cancel_amount) * ? / 100.0),
                           updated_at = NOW()
                     WHERE partner_id = ? AND source = 'PLAYAUTO' AND payout_id IS NULL AND status <> 'PAID'
                    """, newRate, newRate, id);
        }
        return getPartner(companyId, id);
    }

    /** 수수료율을 바꿀 수 있는 역할. 대표와 관리자만 해당한다. */
    private static boolean canEditRate(String role) {
        return "EXECUTIVE".equals(role) || "MANAGER".equals(role);
    }

    /** 수수료율 변경 기록. 파트너와 금액이 어긋났을 때 근거로 본다. */
    public List<Map<String, Object>> listRateChanges(Long companyId, Long partnerId) {
        getPartner(companyId, partnerId);
        return jdbcTemplate.queryForList("""
                SELECT old_rate, new_rate, changed_by, changed_at
                  FROM group_buy_rate_change_log
                 WHERE partner_id = ?
                 ORDER BY changed_at DESC
                 LIMIT 50
                """, partnerId);
    }

    /** 링크가 유출됐을 때 끊고 새로 발급한다. 이전 링크는 즉시 동작하지 않는다. */
    @Transactional
    public Map<String, Object> regenerateToken(Long companyId, Long id) {
        getPartner(companyId, id);
        jdbcTemplate.update(
                "UPDATE group_buy_partner SET access_token = ?, updated_at = NOW() WHERE company_id = ? AND id = ?",
                newToken(), companyId, id);
        return getPartner(companyId, id);
    }

    public Map<String, Object> getPartner(Long companyId, Long id) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT * FROM group_buy_partner WHERE company_id = ? AND id = ?", companyId, id);
        if (rows.isEmpty()) throw new CustomException(404, "파트너를 찾을 수 없습니다.");
        return rows.get(0);
    }

    // ── 내부용: 적립 내역 ─────────────────────────────────────────────

    public List<Map<String, Object>> listCommissions(Long partnerId) {
        return jdbcTemplate.queryForList("""
                SELECT id, deal_id, title, TO_CHAR(period_start, 'YYYY-MM-DD') AS period_start,
                       TO_CHAR(period_end, 'YYYY-MM-DD') AS period_end,
                       order_count, sales_amount, cancel_amount, commission_rate, commission_amount,
                       status, payout_id, memo, source, created_by,
                       TO_CHAR(created_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') AS created_at
                  FROM group_buy_commission WHERE partner_id = ? ORDER BY COALESCE(period_end, CURRENT_DATE) DESC, id DESC
                """, partnerId);
    }

    @Transactional
    public Map<String, Object> addCommission(Long companyId, Long partnerId, Map<String, Object> body, String user) {
        Map<String, Object> partner = getPartner(companyId, partnerId);
        long sales = longOr(body.get("salesAmount"), 0);
        long cancel = longOr(body.get("cancelAmount"), 0);
        if (sales < 0 || cancel < 0) throw new CustomException(400, "금액은 0원 이상이어야 합니다.");
        double r = body.get("commissionRate") == null
                ? ((Number) partner.get("commission_rate")).doubleValue()
                : rate(body.get("commissionRate"), 15);
        long net = Math.max(0, sales - cancel);
        long commission = Math.round(net * r / 100.0);
        String status = status(body.get("status"), "PENDING", COMMISSION_STATUSES);

        Long id = jdbcTemplate.queryForObject("""
                INSERT INTO group_buy_commission (partner_id, deal_id, title, period_start, period_end,
                        order_count, sales_amount, cancel_amount, commission_rate, commission_amount,
                        status, memo, source, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MANUAL', ?) RETURNING id
                """, Long.class, partnerId, longOrNull(body.get("dealId")), text(body.get("title")),
                date(body.get("periodStart")), date(body.get("periodEnd")),
                intOr(body.get("orderCount"), 0), sales, cancel, r, commission, status,
                text(body.get("memo")), user);
        return Map.of("id", id, "commissionAmount", commission);
    }

    @Transactional
    public void updateCommissionStatus(Long companyId, Long commissionId, String nextStatus) {
        String s = status(nextStatus, null, COMMISSION_STATUSES);
        if (s == null) throw new CustomException(400, "상태 값이 올바르지 않습니다.");
        int updated = jdbcTemplate.update("""
                UPDATE group_buy_commission SET status = ?, updated_at = NOW()
                 WHERE id = ? AND partner_id IN (SELECT id FROM group_buy_partner WHERE company_id = ?)
                """, s, commissionId, companyId);
        if (updated == 0) throw new CustomException(404, "적립 내역을 찾을 수 없습니다.");
    }

    @Transactional
    public void deleteCommission(Long companyId, Long commissionId) {
        int deleted = jdbcTemplate.update("""
                DELETE FROM group_buy_commission
                 WHERE id = ? AND payout_id IS NULL
                   AND partner_id IN (SELECT id FROM group_buy_partner WHERE company_id = ?)
                """, commissionId, companyId);
        if (deleted == 0) throw new CustomException(400, "이미 지급에 묶였거나 찾을 수 없는 내역입니다.");
    }

    // ── 전용 링크(로그인 없음) ─────────────────────────────────────────

    /** 토큰으로 찾은 파트너 본인의 실적만 담아 돌려준다. 다른 파트너 정보는 어떤 경로로도 나가지 않는다. */
    public Map<String, Object> portal(String token) {
        Map<String, Object> partner = requirePartnerByToken(token);
        Long partnerId = ((Number) partner.get("id")).longValue();

        List<Map<String, Object>> deals = jdbcTemplate.queryForList("""
                SELECT title, TO_CHAR(period_start, 'YYYY-MM-DD') AS period_start,
                       TO_CHAR(period_end, 'YYYY-MM-DD') AS period_end,
                       order_count, sales_amount, cancel_amount, commission_rate, commission_amount, status
                  FROM group_buy_commission WHERE partner_id = ?
                 ORDER BY COALESCE(period_end, CURRENT_DATE) DESC, id DESC
                """, partnerId);

        Map<String, Object> sums = jdbcTemplate.queryForMap("""
                SELECT COALESCE(SUM(CASE WHEN status = 'CONFIRMED' THEN commission_amount ELSE 0 END), 0) AS confirmed,
                       COALESCE(SUM(CASE WHEN status = 'PENDING'   THEN commission_amount ELSE 0 END), 0) AS pending,
                       COALESCE(SUM(CASE WHEN status = 'PAID'      THEN commission_amount ELSE 0 END), 0) AS paid,
                       COALESCE(SUM(order_count), 0) AS orders,
                       COALESCE(SUM(sales_amount - cancel_amount), 0) AS sales
                  FROM group_buy_commission WHERE partner_id = ?
                """, partnerId);

        List<Map<String, Object>> payouts = jdbcTemplate.queryForList("""
                SELECT gross_amount, withholding_tax, net_amount, status,
                       TO_CHAR(requested_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS requested_at
                  FROM group_buy_payout WHERE partner_id = ? ORDER BY id DESC LIMIT 20
                """, partnerId);

        long confirmed = ((Number) sums.get("confirmed")).longValue();
        long threshold = ((Number) partner.get("payout_threshold")).longValue();
        boolean hasOpenRequest = !jdbcTemplate.queryForList(
                "SELECT 1 FROM group_buy_payout WHERE partner_id = ? AND status IN ('REQUESTED','APPROVED')",
                partnerId).isEmpty();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("partnerName", partner.get("name"));
        out.put("channel", partner.get("channel"));
        out.put("commissionRate", partner.get("commission_rate"));
        out.put("threshold", threshold);
        out.put("confirmedAmount", confirmed);
        out.put("pendingAmount", ((Number) sums.get("pending")).longValue());
        out.put("paidAmount", ((Number) sums.get("paid")).longValue());
        out.put("orderCount", ((Number) sums.get("orders")).longValue());
        out.put("salesAmount", ((Number) sums.get("sales")).longValue());
        out.put("remainingToThreshold", Math.max(0, threshold - confirmed));
        out.put("canRequest", confirmed >= threshold && !hasOpenRequest);
        out.put("hasOpenRequest", hasOpenRequest);
        out.put("deals", deals);
        out.put("payouts", payouts);
        return out;
    }

    /** 파트너가 [입금 요청]을 누르면 확정 적립금을 묶어 지출결의서를 만든다. */
    @Transactional
    public Map<String, Object> requestPayout(String token) {
        Map<String, Object> partner = requirePartnerByToken(token);
        Long partnerId = ((Number) partner.get("id")).longValue();
        long threshold = ((Number) partner.get("payout_threshold")).longValue();

        if (!jdbcTemplate.queryForList(
                "SELECT 1 FROM group_buy_payout WHERE partner_id = ? AND status IN ('REQUESTED','APPROVED')",
                partnerId).isEmpty()) {
            throw new CustomException(400, "이미 처리 중인 입금 요청이 있습니다.");
        }

        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT id, commission_amount FROM group_buy_commission WHERE partner_id = ? AND status = 'CONFIRMED'",
                partnerId);
        long gross = rows.stream().mapToLong(r -> ((Number) r.get("commission_amount")).longValue()).sum();
        if (gross < threshold) {
            throw new CustomException(400, "요청 가능 금액에 도달하지 않았습니다.");
        }

        long tax = withholdingTax(gross);
        long net = gross - tax;
        Long payoutId = jdbcTemplate.queryForObject("""
                INSERT INTO group_buy_payout (company_id, partner_id, gross_amount, withholding_tax, net_amount)
                VALUES (?, ?, ?, ?, ?) RETURNING id
                """, Long.class, ((Number) partner.get("company_id")).longValue(), partnerId, gross, tax, net);

        for (Map<String, Object> row : rows) {
            jdbcTemplate.update("UPDATE group_buy_commission SET payout_id = ?, updated_at = NOW() WHERE id = ?",
                    payoutId, ((Number) row.get("id")).longValue());
        }

        Long requestId = createPaymentRequest(partner, payoutId, gross, tax, net, rows.size());
        if (requestId != null) {
            jdbcTemplate.update("UPDATE group_buy_payout SET payment_request_id = ? WHERE id = ?", requestId, payoutId);
        }
        return Map.of("payoutId", payoutId, "grossAmount", gross, "withholdingTax", tax, "netAmount", net);
    }

    /** 보내주신 지출결의서와 같은 형태로 결재함에 올린다. 계좌 정보는 넣지 않는다. */
    private Long createPaymentRequest(Map<String, Object> partner, Long payoutId,
                                      long gross, long tax, long net, int dealCount) {
        String name = String.valueOf(partner.get("name"));
        LocalDate scheduled = LocalDate.now(java.time.ZoneId.of("Asia/Seoul")).plusDays(3);
        String purpose = "[공구 %s / %,d원 / 지급요청일: %s]".formatted(name, net, scheduled);
        String detail = """
                %s 공동구매 판매수수료 정산 건 (적립금 입금 요청 #%d)

                1. 정산 대상: 구매확정된 공구 %d건
                2. 수수료 합계: %,d원 (세전)
                3. 원천징수(사업소득 3.3%%): %,d원
                4. 실지급액: %,d원

                ※ 파트너 전용 페이지에서 접수된 요청입니다.
                ※ 계좌 정보는 별도 확인 후 입력해 주세요.
                """.formatted(name, payoutId, dealCount, gross, tax, net);
        try {
            return jdbcTemplate.queryForObject("""
                    INSERT INTO executive_payment_request
                        (company_id, request_type, flow_type, counterparty, requester_name,
                         amount, request_date, scheduled_date, purpose, detail_reason,
                         expense_category, status)
                    VALUES (?, 'EXPENSE_APPROVAL', 'OUTFLOW', ?, ?, ?, CURRENT_DATE, ?, ?, ?, '판매수수료', 'SUBMITTED')
                    RETURNING id
                    """, Long.class, ((Number) partner.get("company_id")).longValue(), name,
                    String.valueOf(partner.get("owner_name") == null ? "공구 담당자" : partner.get("owner_name")),
                    java.math.BigDecimal.valueOf(net), java.sql.Date.valueOf(scheduled), purpose, detail);
        } catch (Exception e) {
            // 결의서 생성이 실패해도 요청 자체는 남겨 둔다. 담당자가 화면에서 보고 수동으로 올릴 수 있다.
            return null;
        }
    }

    // ── 내부용: 지급 요청 처리 ────────────────────────────────────────

    public List<Map<String, Object>> listPayouts(Long companyId, String status) {
        StringBuilder sql = new StringBuilder("""
                SELECT o.id, o.partner_id, p.name AS partner_name, o.gross_amount, o.withholding_tax,
                       o.net_amount, o.status, o.payment_request_id, o.handled_by, o.note,
                       TO_CHAR(o.requested_at AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') AS requested_at
                  FROM group_buy_payout o JOIN group_buy_partner p ON p.id = o.partner_id
                 WHERE o.company_id = ?
                """);
        List<Object> params = new ArrayList<>();
        params.add(companyId);
        if (status != null && !status.isBlank()) {
            sql.append(" AND o.status = ?");
            params.add(status.trim().toUpperCase());
        }
        sql.append(" ORDER BY o.id DESC");
        return jdbcTemplate.queryForList(sql.toString(), params.toArray());
    }

    @Transactional
    public void updatePayoutStatus(Long companyId, Long payoutId, String nextStatus, String note, String user) {
        String s = status(nextStatus, null, PAYOUT_STATUSES);
        if (s == null) throw new CustomException(400, "상태 값이 올바르지 않습니다.");
        int updated = jdbcTemplate.update("""
                UPDATE group_buy_payout SET status = ?, note = COALESCE(?, note), handled_by = ?, handled_at = NOW()
                 WHERE company_id = ? AND id = ?
                """, s, note, user, companyId, payoutId);
        if (updated == 0) throw new CustomException(404, "지급 요청을 찾을 수 없습니다.");

        if ("PAID".equals(s)) {
            jdbcTemplate.update("UPDATE group_buy_commission SET status = 'PAID', updated_at = NOW() WHERE payout_id = ?", payoutId);
        } else if ("REJECTED".equals(s)) {
            // 반려하면 적립금을 다시 요청 가능한 상태로 돌려놓는다.
            jdbcTemplate.update("UPDATE group_buy_commission SET payout_id = NULL, updated_at = NOW() WHERE payout_id = ?", payoutId);
        }
    }

    // ── 공용 ─────────────────────────────────────────────────────────

    /** 사업소득 3.3% — 소득세 3%, 지방소득세 0.3%, 각각 10원 미만 절사. */
    static long withholdingTax(long gross) {
        long incomeTax = (long) Math.floor(gross * 0.03 / 10) * 10;
        long localTax = (long) Math.floor(gross * 0.003 / 10) * 10;
        return incomeTax + localTax;
    }

    private Map<String, Object> requirePartnerByToken(String token) {
        if (token == null || token.length() < 20) throw new CustomException(404, "유효하지 않은 주소입니다.");
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT * FROM group_buy_partner WHERE access_token = ? AND token_enabled = TRUE", token);
        if (rows.isEmpty()) throw new CustomException(404, "유효하지 않은 주소입니다.");
        return rows.get(0);
    }

    private static String newToken() {
        byte[] bytes = new byte[33];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String text(Object value) {
        if (value == null) return null;
        String s = String.valueOf(value).trim();
        return s.isEmpty() ? null : s;
    }

    private static String status(Object value, String fallback, Set<String> allowed) {
        String s = text(value);
        if (s == null) return fallback;
        s = s.toUpperCase();
        return allowed.contains(s) ? s : fallback;
    }

    private static double rate(Object value, double fallback) {
        if (value == null) return fallback;
        try {
            double r = Double.parseDouble(String.valueOf(value));
            if (r < 0 || r > 100) throw new CustomException(400, "수수료율은 0~100 사이여야 합니다.");
            return r;
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    private static int intOr(Object value, int fallback) {
        if (value == null) return fallback;
        try { return Integer.parseInt(String.valueOf(value).replaceAll("[^0-9-]", "")); }
        catch (NumberFormatException e) { return fallback; }
    }

    private static long longOr(Object value, long fallback) {
        if (value == null) return fallback;
        try { return Long.parseLong(String.valueOf(value).replaceAll("[^0-9-]", "")); }
        catch (NumberFormatException e) { return fallback; }
    }

    private static Long longOrNull(Object value) {
        String s = text(value);
        if (s == null) return null;
        try { return Long.parseLong(s); } catch (NumberFormatException e) { return null; }
    }

    private static java.sql.Date date(Object value) {
        String s = text(value);
        if (s == null) return null;
        try { return java.sql.Date.valueOf(LocalDate.parse(s)); }
        catch (Exception e) { return null; }
    }

    /**
     * 파트너를 고르기 전에 보여 줄 전체 현황.
     * 월별 매출 추이와 파트너별 비중을 한 번에 돌려준다. 자동 집계된 주문만 본다.
     */
    public Map<String, Object> summary(Long companyId) {
        List<Map<String, Object>> monthly = jdbcTemplate.queryForList("""
                SELECT TO_CHAR(ord_time AT TIME ZONE 'Asia/Seoul', 'YYYY-MM') AS ym,
                       COALESCE(SUM(goods_amt) FILTER (WHERE bucket = 'CONFIRMED'), 0) AS confirmed_amt,
                       COALESCE(SUM(goods_amt) FILTER (WHERE bucket = 'PENDING'), 0) AS pending_amt,
                       COALESCE(SUM(goods_amt) FILTER (WHERE bucket = 'CANCELLED'), 0) AS cancelled_amt,
                       COUNT(*) FILTER (WHERE bucket <> 'CANCELLED') AS order_count
                  FROM group_buy_order
                 WHERE company_id = ? AND ord_time IS NOT NULL
                 GROUP BY 1
                 ORDER BY 1
                """, companyId);

        List<Map<String, Object>> byPartner = jdbcTemplate.queryForList("""
                SELECT p.id, p.name, p.commission_rate,
                       COALESCE(SUM(o.goods_amt) FILTER (WHERE o.bucket <> 'CANCELLED'), 0) AS sales_amount,
                       COUNT(o.uniq) FILTER (WHERE o.bucket <> 'CANCELLED') AS order_count,
                       MAX(o.ord_time) AS last_order_at
                  FROM group_buy_partner p
                  LEFT JOIN group_buy_order o ON o.partner_id = p.id
                 WHERE p.company_id = ?
                 GROUP BY p.id, p.name, p.commission_rate
                 ORDER BY sales_amount DESC
                """, companyId);

        Map<String, Object> totals = jdbcTemplate.queryForMap("""
                SELECT COALESCE(SUM(goods_amt) FILTER (WHERE bucket <> 'CANCELLED'), 0) AS sales_amount,
                       COALESCE(SUM(goods_amt) FILTER (WHERE bucket = 'CONFIRMED'), 0) AS confirmed_amount,
                       COALESCE(SUM(goods_amt) FILTER (WHERE bucket = 'PENDING'), 0) AS pending_amount,
                       COUNT(*) FILTER (WHERE bucket <> 'CANCELLED') AS order_count,
                       COUNT(*) FILTER (WHERE bucket = 'CANCELLED') AS cancelled_count,
                       MAX(ord_time) AS last_order_at
                  FROM group_buy_order WHERE company_id = ?
                """, companyId);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("monthly", monthly);
        out.put("byPartner", byPartner);
        out.put("totals", totals);
        return out;
    }
}
