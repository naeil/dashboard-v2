package naeil.dashboard.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import naeil.dashboard.common.api.PlayAutoApiClient;
import naeil.dashboard.common.exception.CustomException;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 3PL 출고 자동화 (Phase 1).
 *
 * 플레이오토에서 당일 주문을 끌어와 → 네이버·올리브영을 빼고 → 품목명으로 창고를 나눠
 * → 3PL 출고 엑셀(단백깡/냉동/상온/확인필요 4시트)을 만들고 이력을 남긴다.
 *
 * 분류 규칙은 검증된 convert_3pl.py 와 동일하다. 바꾸면 사람이 만들던 파일과 결과가 달라진다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ThreePlDispatchService {

    private static final Long DEFAULT_COMPANY_ID = 1L;
    private static final DateTimeFormatter DAY = DateTimeFormatter.ISO_DATE;

    public static final String ZONE_DANBAEK = "단백깡";
    public static final String ZONE_COLD = "냉동";
    public static final String ZONE_ROOM = "상온";
    public static final String ZONE_CHECK = "확인필요";
    private static final List<String> SHEETS = List.of(ZONE_DANBAEK, ZONE_COLD, ZONE_ROOM, ZONE_CHECK);

    /** 3PL 출고 파일 13컬럼. 순서 고정 — 3PL이 이 순서로 읽는다. */
    private static final List<String> HEADERS = List.of(
            "묶음번호", "주문일", "보내는분성명", "보내는분전화번호", "주소",
            "받는분성명", "받는분전화번호", "주문자전화번호", "받는분주소(전체, 분할)",
            "품목명", "수량", "배송메세지1", "우편번호");

    /**
     * 키워드 규칙. 마스터표에 없는 품목을 브랜드로 잡는다. convert_3pl.py 의 RULES 와 같다.
     * 순서가 의미를 가진다 — 위에서부터 먼저 걸리는 쪽으로 간다.
     */
    private static final List<Map.Entry<String, List<String>>> KEYWORD_RULES = List.of(
            Map.entry(ZONE_DANBAEK, List.of("단백깡", "단백퐁")),
            Map.entry(ZONE_COLD, List.of("프리하닭", "돈까스", "삼겹살", "돈목살", "돈목전지", "돈전지", "수육", "통살", "큐브")),
            Map.entry(ZONE_ROOM, List.of("당근효소", "생생효소", "효소", "논알콜맥주", "맥주", "당근")));

    /**
     * 우리 3PL을 거치지 않는 채널.
     * 네이버 N배송은 네이버가 직접 보내고, 올리브영은 창고 입고라서 일별 출고가 아니다.
     * 쇼핑몰 이름에 이 조각이 들어가면 뺀다. 실제 채널 표기는 첫 실행 로그(shopNames)로 확인할 것.
     */
    private static final List<String> EXCLUDE_NAVER = List.of("N배송", "엔배송", "도착보장");
    private static final List<String> EXCLUDE_OLIVEYOUNG = List.of("올리브영", "올리브 영", "oliveyoung");

    private final PlayAutoApiClient playAutoApiClient;
    private final IntegrationSettingService integrationSettingService;
    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper = new ObjectMapper();

    // ===== 분류 =====

    /** 품목명 → 단백깡 / 냉동 / 상온, 못 정하면 null(= 확인필요). */
    public String classify(String itemName, List<Map<String, Object>> mapping) {
        String name = itemName == null ? "" : itemName.trim();
        if (name.isEmpty()) {
            return null;                        // 빈 품목명은 사람이 봐야 한다
        }
        // 1순위: 마스터표 양방향 부분일치
        for (Map<String, Object> row : mapping) {
            String target = String.valueOf(row.get("item_name")).trim();
            if (target.isEmpty()) continue;
            if (name.contains(target) || target.contains(name)) {
                String zone = normalizeZone(String.valueOf(row.get("zone")));
                if (zone != null) return zone;
            }
        }
        // 2순위: 키워드
        for (Map.Entry<String, List<String>> rule : KEYWORD_RULES) {
            for (String keyword : rule.getValue()) {
                if (name.contains(keyword)) return rule.getKey();
            }
        }
        return null;                            // 새 품목 — 사람이 봐야 한다
    }

    /** "단백깡/상온" 처럼 섞여 와도 포함 문자열로 판정한다. */
    private String normalizeZone(String raw) {
        String zone = raw == null ? "" : raw.trim();
        if (zone.contains(ZONE_DANBAEK)) return ZONE_DANBAEK;
        if (zone.contains(ZONE_COLD)) return ZONE_COLD;
        if (zone.contains(ZONE_ROOM)) return ZONE_ROOM;
        return null;
    }

    // ===== 출고 파일 생성 =====

    @Transactional
    public Map<String, Object> generateDispatch(Long companyId, LocalDate date) {
        Long company = companyId == null ? DEFAULT_COMPANY_ID : companyId;
        LocalDate target = date == null ? LocalDate.now() : date;

        IntegrationSettingService.PlayAutoCredentials cred =
                integrationSettingService.getValidPlayAutoCredentials(company);
        JsonNode root = playAutoApiClient.getOrderList(
                cred.accessToken(), cred.apiKey(), target.format(DAY), target.format(DAY));
        if (root == null) {
            throw new CustomException(502, "플레이오토에서 주문을 가져오지 못했습니다.");
        }
        JsonNode results = root.path("results");
        if (!results.isArray()) {
            throw new CustomException(502, "플레이오토 주문 응답 형식이 예상과 다릅니다.");
        }

        logFieldNamesOnce(results);

        List<Map<String, Object>> mapping = loadZoneMapping(company);

        Map<String, List<List<String>>> buckets = new LinkedHashMap<>();
        for (String sheet : SHEETS) buckets.put(sheet, new ArrayList<>());

        List<Map<String, Object>> checkRows = new ArrayList<>();
        Map<String, Long> productQty = new LinkedHashMap<>();
        Set<String> shopNames = new LinkedHashSet<>();
        int total = 0;
        int excludedNaver = 0;
        int excludedOliveYoung = 0;

        for (JsonNode node : results) {
            total++;
            String shopName = firstText(node, "shop_name", "shop_cd", "pa_shop_cd");
            if (shopName != null && !shopName.isBlank()) shopNames.add(shopName);

            // 12/16: 플레이오토에 도착보장 전용 필드가 따로 있다. 쇼핑몰 이름 글자 맞추기보다 이쪽이 확실하다.
            // delivery_attribute_type = guarantee(도착보장), ship_ser_name = 당일발송/당일택배/도착보장/스타배송/오늘출발
            String attrType = firstText(node, "delivery_attribute_type");
            String shipSer = firstText(node, "ship_ser_name");
            boolean naverFast = "guarantee".equalsIgnoreCase(nvl(attrType))
                    || containsAny(shipSer, EXCLUDE_NAVER)
                    || containsAny(shopName, EXCLUDE_NAVER);
            if (naverFast) {
                excludedNaver++;
                continue;
            }
            if (containsAny(shopName, EXCLUDE_OLIVEYOUNG)) {
                excludedOliveYoung++;
                continue;
            }

            String itemName = firstText(node, "shop_sale_name", "sale_name", "prod_name", "shop_opt_name");
            String zone = classify(itemName, mapping);
            String sheet = zone == null ? ZONE_CHECK : zone;

            buckets.get(sheet).add(toRow(node, target, itemName));

            if (zone == null) {
                Map<String, Object> check = new LinkedHashMap<>();
                check.put("recv", firstText(node, "recv_name", "to_name", "order_name"));
                check.put("item", itemName);
                check.put("reason", (itemName == null || itemName.isBlank()) ? "품목 누락" : "새 품목");
                checkRows.add(check);
            } else {
                String key = (itemName == null || itemName.isBlank()) ? "(품목명 없음)" : itemName;
                productQty.merge(key, parseQty(node), Long::sum);
            }
        }

        byte[] file = buildWorkbook(buckets);
        String fileName = "3PL_출고_" + target.format(DateTimeFormatter.ofPattern("yyyyMMdd")) + ".xlsx";

        int danbaek = buckets.get(ZONE_DANBAEK).size();
        int cold = buckets.get(ZONE_COLD).size();
        int room = buckets.get(ZONE_ROOM).size();
        int check = buckets.get(ZONE_CHECK).size();

        List<Map<String, Object>> topProducts = productQty.entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue(Comparator.reverseOrder()))
                .limit(20)
                .map(e -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("name", e.getKey());
                    m.put("qty", e.getValue());
                    m.put("zone", classify(e.getKey(), mapping));
                    return m;
                })
                .toList();

        Long id = jdbcTemplate.queryForObject("""
                INSERT INTO three_pl_dispatch
                    (company_id, dispatch_date, total_cnt, danbaek_cnt, cold_cnt, room_cnt, check_cnt,
                     excluded_naver, excluded_oliveyoung, file_name, file_bytes, check_rows, top_products, status)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'GENERATED')
                RETURNING id
                """, Long.class,
                company, target, total, danbaek, cold, room, check,
                excludedNaver, excludedOliveYoung, fileName, file,
                toJson(checkRows), toJson(topProducts));

        log.info("[3PL] {} 출고파일 생성 — 수집 {}건, 대상 {}건(단백깡 {} / 냉동 {} / 상온 {}), 확인필요 {}건, 제외 네이버 {} · 올리브영 {}",
                target, total, danbaek + cold + room, danbaek, cold, room, check, excludedNaver, excludedOliveYoung);
        if (!shopNames.isEmpty()) {
            log.info("[3PL] 이 날 들어온 채널: {}", shopNames);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("date", target.toString());
        out.put("fileName", fileName);
        out.put("total", total);
        out.put("target3pl", danbaek + cold + room);
        out.put("checkNeed", check);
        return out;
    }

    /** 주문 한 건 → 3PL 13컬럼 한 행. */
    private List<String> toRow(JsonNode node, LocalDate fallbackDate, String itemName) {
        String ordTime = firstText(node, "ord_time", "wdate", "pay_time");
        String orderDate = (ordTime == null || ordTime.isBlank())
                ? fallbackDate.toString()
                : (ordTime.length() >= 10 ? ordTime.substring(0, 10) : ordTime);

        List<String> row = new ArrayList<>(HEADERS.size());
        // 12/16: 플레이오토 개발자센터 문서에서 실제 필드명을 확인했다. 추측해 둔 이름들을 실제 이름으로 바꾼다.
        // 3PL 이 실제로 쓰는 파일을 보면 '보내는분'은 주문자이고, '주소'는 받는분 주소와 같은 값이다.
        String address = nvl(joinAddress(node));
        row.add(nvl(firstText(node, "bundle_no", "uniq")));                  // 묶음번호
        row.add(orderDate);
        row.add(nvl(firstText(node, "order_name", "to_name")));              // 보내는분 성명 = 주문자
        row.add(nvl(firstText(node, "order_htel", "order_tel")));            // 보내는분 전화 = 주문자 연락처
        row.add(address);                                                     // 주소 (받는분 주소와 같다)
        row.add(nvl(firstText(node, "to_name")));                            // 받는분 성명
        row.add(nvl(firstText(node, "to_htel", "to_tel")));                  // 받는분 전화
        row.add(nvl(firstText(node, "order_htel", "order_tel")));            // 주문자 전화
        row.add(address);                                                     // 받는분 주소
        row.add(nvl(itemName));
        row.add(String.valueOf(parseQty(node)));
        row.add(nvl(firstText(node, "ship_msg")));                           // 배송메세지
        row.add(nvl(firstText(node, "to_zipcd")));                           // 우편번호
        return row;
    }

    private String joinAddress(JsonNode node) {
        String a1 = firstText(node, "to_addr1");
        String a2 = firstText(node, "to_addr2");
        if (a1 == null && a2 == null) return null;
        if (a1 == null) return a2;
        if (a2 == null) return a1;
        return (a1 + " " + a2).trim();
    }

    private byte[] buildWorkbook(Map<String, List<List<String>>> buckets) {
        try (XSSFWorkbook workbook = new XSSFWorkbook();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            for (String sheetName : SHEETS) {
                Sheet sheet = workbook.createSheet(sheetName);
                Row header = sheet.createRow(0);
                for (int i = 0; i < HEADERS.size(); i++) {
                    header.createCell(i).setCellValue(HEADERS.get(i));
                }
                List<List<String>> rows = buckets.get(sheetName);
                for (int r = 0; r < rows.size(); r++) {
                    Row row = sheet.createRow(r + 1);
                    List<String> values = rows.get(r);
                    for (int c = 0; c < values.size(); c++) {
                        row.createCell(c).setCellValue(values.get(c));
                    }
                }
            }
            workbook.write(out);
            return out.toByteArray();
        } catch (Exception e) {
            log.error("[3PL] 엑셀 생성 실패", e);
            throw new CustomException(500, "출고 파일을 만들지 못했습니다: " + e.getMessage());
        }
    }

    // ===== 현황판 =====

    public Map<String, Object> getDashboard(Long companyId) {
        Long company = companyId == null ? DEFAULT_COMPANY_ID : companyId;

        List<Map<String, Object>> latest = jdbcTemplate.queryForList("""
                SELECT id, dispatch_date, total_cnt, danbaek_cnt, cold_cnt, room_cnt, check_cnt,
                       excluded_naver, excluded_oliveyoung, file_name, check_rows, top_products,
                       email_sent_at, status, created_at
                  FROM three_pl_dispatch
                 WHERE company_id = ?
                 ORDER BY dispatch_date DESC, id DESC
                 LIMIT 1
                """, company);

        Map<String, Object> out = new LinkedHashMap<>();
        if (latest.isEmpty()) {
            out.put("date", LocalDate.now().toString());
            out.put("generated", false);
            out.put("collected", 0);
            out.put("target3pl", 0);
            out.put("excludedNaver", 0);
            out.put("excludedOliveyoung", 0);
            out.put("checkNeed", 0);
            out.put("zones", Map.of(ZONE_DANBAEK, 0, ZONE_COLD, 0, ZONE_ROOM, 0));
            out.put("pipeline", pipeline(false, false));
            out.put("topProducts", List.of());
            out.put("trend7d", List.of());
            out.put("checkRows", List.of());
            return out;
        }

        Map<String, Object> row = latest.get(0);
        int danbaek = intOf(row.get("danbaek_cnt"));
        int cold = intOf(row.get("cold_cnt"));
        int room = intOf(row.get("room_cnt"));

        out.put("id", row.get("id"));
        out.put("date", String.valueOf(row.get("dispatch_date")));
        out.put("generated", true);
        out.put("generatedAt", String.valueOf(row.get("created_at")));
        out.put("fileName", row.get("file_name"));
        out.put("collected", intOf(row.get("total_cnt")));
        out.put("target3pl", danbaek + cold + room);
        out.put("excludedNaver", intOf(row.get("excluded_naver")));
        out.put("excludedOliveyoung", intOf(row.get("excluded_oliveyoung")));
        out.put("checkNeed", intOf(row.get("check_cnt")));
        out.put("zones", new LinkedHashMap<>(Map.of(ZONE_DANBAEK, danbaek, ZONE_COLD, cold, ZONE_ROOM, room)));
        out.put("pipeline", pipeline(true, row.get("email_sent_at") != null));
        out.put("emailSentAt", row.get("email_sent_at"));
        out.put("topProducts", fromJsonList(row.get("top_products")));
        out.put("checkRows", fromJsonList(row.get("check_rows")));
        out.put("trend7d", trend(company));
        return out;
    }

    /**
     * 처리 현황. 수집·분류는 Phase 1 에서 실제로 돈다.
     * 발송(Phase 2)·송장(Phase 3)은 아직 만들지 않았으므로 '준비중'으로 둔다 — 안 한 일을 했다고 표시하지 않는다.
     */
    private Map<String, Object> pipeline(boolean generated, boolean sent) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("collect", generated ? "DONE" : "WAITING");
        p.put("classify", generated ? "DONE" : "WAITING");
        p.put("send", sent ? "DONE" : "WAITING");
        p.put("invoice", "PHASE3");
        return p;
    }

    private List<Map<String, Object>> trend(Long companyId) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList("""
                SELECT DISTINCT ON (dispatch_date)
                       dispatch_date, danbaek_cnt, cold_cnt, room_cnt
                  FROM three_pl_dispatch
                 WHERE company_id = ?
                   AND dispatch_date >= CURRENT_DATE - INTERVAL '6 days'
                 ORDER BY dispatch_date DESC, id DESC
                """, companyId);

        // 날짜 오름차순으로 되돌린다 (그래프는 왼쪽이 과거)
        Map<String, Map<String, Object>> byDate = new TreeMap<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> point = new LinkedHashMap<>();
            String date = String.valueOf(r.get("dispatch_date"));
            point.put("date", date);
            point.put(ZONE_DANBAEK, intOf(r.get("danbaek_cnt")));
            point.put(ZONE_COLD, intOf(r.get("cold_cnt")));
            point.put(ZONE_ROOM, intOf(r.get("room_cnt")));
            byDate.put(date, point);
        }
        return new ArrayList<>(byDate.values());
    }

    public Map<String, Object> getFile(Long companyId, Long id) {
        Long company = companyId == null ? DEFAULT_COMPANY_ID : companyId;
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT file_name, file_bytes FROM three_pl_dispatch WHERE company_id = ? AND id = ?",
                company, id);
        if (rows.isEmpty() || rows.get(0).get("file_bytes") == null) {
            throw new CustomException(404, "출고 파일을 찾을 수 없습니다.");
        }
        return rows.get(0);
    }

    // ===== 품목 보관구분 마스터 =====

    public List<Map<String, Object>> listZones(Long companyId) {
        return jdbcTemplate.queryForList("""
                SELECT id, item_name, zone, created_at
                  FROM product_storage_zone
                 WHERE company_id = ?
                 ORDER BY zone, item_name
                """, companyId == null ? DEFAULT_COMPANY_ID : companyId);
    }

    @Transactional
    public Map<String, Object> saveZone(Long companyId, String itemName, String zone) {
        String name = itemName == null ? "" : itemName.trim();
        String normalized = normalizeZone(zone);
        if (name.isEmpty()) throw new CustomException(400, "품목명을 입력해 주세요.");
        if (normalized == null) throw new CustomException(400, "보관구분은 단백깡 / 냉동 / 상온 중 하나여야 합니다.");

        jdbcTemplate.update("""
                INSERT INTO product_storage_zone (company_id, item_name, zone)
                VALUES (?,?,?)
                ON CONFLICT (company_id, item_name) DO UPDATE SET zone = EXCLUDED.zone
                """, companyId == null ? DEFAULT_COMPANY_ID : companyId, name, normalized);
        return Map.of("itemName", name, "zone", normalized);
    }

    @Transactional
    public void deleteZone(Long companyId, Long id) {
        jdbcTemplate.update("DELETE FROM product_storage_zone WHERE company_id = ? AND id = ?",
                companyId == null ? DEFAULT_COMPANY_ID : companyId, id);
    }

    private List<Map<String, Object>> loadZoneMapping(Long companyId) {
        return jdbcTemplate.queryForList(
                "SELECT item_name, zone FROM product_storage_zone WHERE company_id = ? ORDER BY LENGTH(item_name) DESC",
                companyId);
    }

    // ===== 보조 =====

    /**
     * 플레이오토 주문 응답의 배송 필드명은 문서가 공개돼 있지 않아 코드에 확정할 수 없었다.
     * 첫 주문 한 건의 키 목록을 로그로 남겨, 실제 이름을 보고 별칭을 줄일 수 있게 한다.
     */
    private void logFieldNamesOnce(JsonNode results) {
        if (!results.isArray() || results.isEmpty()) return;
        JsonNode first = results.get(0);
        List<String> keys = new ArrayList<>();
        for (Iterator<String> it = first.fieldNames(); it.hasNext(); ) keys.add(it.next());
        log.info("[3PL] 플레이오토 주문 응답 필드 목록 ({}개): {}", keys.size(), keys);
    }

    private String firstText(JsonNode node, String... names) {
        for (String name : names) {
            JsonNode value = node.path(name);
            if (value.isMissingNode() || value.isNull()) continue;
            String text = value.asText("").trim();
            if (!text.isEmpty()) return text;
        }
        return null;
    }

    private long parseQty(JsonNode node) {
        // 12/16: 문서상 실제 이름은 sale_cnt 다. sales_cnt 로 추측해 둔 탓에 수량이 비어 나올 뻔했다.
        String raw = firstText(node, "sale_cnt", "sales_cnt", "ord_qty", "qty");
        if (raw == null) return 1L;
        try {
            return Math.max(1L, Long.parseLong(raw.replaceAll("[^0-9-]", "")));
        } catch (NumberFormatException e) {
            return 1L;
        }
    }

    private boolean containsAny(String value, List<String> tokens) {
        if (value == null || value.isBlank()) return false;
        String lower = value.toLowerCase();
        for (String token : tokens) {
            if (lower.contains(token.toLowerCase())) return true;
        }
        return false;
    }

    private String nvl(String value) {
        return value == null ? "" : value;
    }

    private int intOf(Object value) {
        return value instanceof Number number ? number.intValue() : 0;
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception e) {
            return "[]";
        }
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> fromJsonList(Object raw) {
        if (raw == null) return List.of();
        try {
            return objectMapper.readValue(String.valueOf(raw), List.class);
        } catch (Exception e) {
            return List.of();
        }
    }

    // ===== 발주처 명단 (12/16 대표 지시: 대시보드에서 등록한다) =====

    public List<Map<String, Object>> listPartners(Long companyId, boolean onlyActive) {
        String sql = """
                SELECT id, brand, email, note, active, created_at
                  FROM po_partner
                 WHERE company_id = ?
                """ + (onlyActive ? " AND active = TRUE" : "") + " ORDER BY brand, email";
        return jdbcTemplate.queryForList(sql, companyId == null ? DEFAULT_COMPANY_ID : companyId);
    }

    public Map<String, Object> savePartner(Long companyId, String brand, String email, String note) {
        String b = brand == null ? "" : brand.trim();
        // 주소는 소문자로 저장한다. 메일 수신기가 소문자로 맞춰보기 때문이다.
        String e = email == null ? "" : email.trim().toLowerCase();
        if (b.isEmpty()) throw new CustomException(400, "거래처 이름을 입력해 주세요.");
        if (!e.matches("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")) throw new CustomException(400, "이메일 주소를 확인해 주세요.");

        jdbcTemplate.update("""
                INSERT INTO po_partner (company_id, brand, email, note, active)
                VALUES (?,?,?,?,TRUE)
                ON CONFLICT (company_id, email)
                DO UPDATE SET brand = EXCLUDED.brand, note = EXCLUDED.note, active = TRUE
                """, companyId == null ? DEFAULT_COMPANY_ID : companyId, b, e,
                note == null ? null : note.trim());
        return Map.of("brand", b, "email", e);
    }

    public void deletePartner(Long companyId, Long id) {
        jdbcTemplate.update("DELETE FROM po_partner WHERE company_id = ? AND id = ?",
                companyId == null ? DEFAULT_COMPANY_ID : companyId, id);
    }

    /** 끄고 켜기. 거래가 끊긴 곳을 지우지 않고 명단에서만 뺀다. */
    public void setPartnerActive(Long companyId, Long id, boolean active) {
        jdbcTemplate.update("UPDATE po_partner SET active = ? WHERE company_id = ? AND id = ?",
                active, companyId == null ? DEFAULT_COMPANY_ID : companyId, id);
    }
}
