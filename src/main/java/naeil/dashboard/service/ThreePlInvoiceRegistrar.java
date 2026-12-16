package naeil.dashboard.service;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import naeil.dashboard.common.api.PlayAutoApiClient;
import org.springframework.stereotype.Service;

/**
 * 3PL 이 회신한 송장번호를 플레이오토에 등록한다.
 *
 * 12/16 대표 결정:
 * - 한 번 호출로 바로 출고완료까지 간다(change_complete = true).
 *   3PL 이 송장을 준 시점이면 물건은 이미 나간 것이므로 출고완료가 사실에 맞다.
 * - 이미 송장이 붙어 있는 주문은 덮어쓰지 않는다(overwrite = false).
 *   잘못 덮어쓰면 고객에게 엉뚱한 송장이 나가고 되돌릴 수 없다.
 *   덮어써야 하는 건은 실패 목록으로 올려서 사람이 판단한다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ThreePlInvoiceRegistrar {

    /** CJ대한통운. 3PL 이 쓰는 택배사다. 회신 파일에 택배사가 없으면 이걸 쓴다. */
    private static final String DEFAULT_CARRIER = "4";

    /** 플레이오토가 한 번에 받는 양을 모르니 끊어서 보낸다. */
    private static final int CHUNK = 200;

    private final PlayAutoApiClient playAutoApiClient;
    private final IntegrationSettingService integrationSettingService;

    public Map<String, Object> register(Long companyId, List<Map<String, String>> rows, boolean overwrite) {
        List<Map<String, String>> orders = new ArrayList<>();
        List<String> skipped = new ArrayList<>();

        for (Map<String, String> r : rows == null ? List.<Map<String, String>>of() : rows) {
            if (r == null) continue;
            String bundle = trim(r.get("bundle_no"));
            String invoice = trim(r.get("invoice_no"));
            String carrier = trim(r.get("carr_no"));
            if (carrier.isEmpty()) carrier = DEFAULT_CARRIER;

            // 묶음번호나 송장번호가 비면 보내봐야 실패한다. 보내지 말고 사람에게 알린다.
            if (bundle.isEmpty() || invoice.isEmpty()) {
                skipped.add(bundle.isEmpty() ? "(묶음번호 없음)" : bundle);
                continue;
            }
            Map<String, String> one = new LinkedHashMap<>();
            one.put("bundle_no", bundle);
            one.put("carr_no", carrier);
            one.put("invoice_no", invoice);
            orders.add(one);
        }

        int success = 0;
        List<Map<String, String>> failed = new ArrayList<>();

        if (!orders.isEmpty()) {
            var cred = integrationSettingService.getValidPlayAutoCredentials(companyId);
            for (int from = 0; from < orders.size(); from += CHUNK) {
                List<Map<String, String>> part = orders.subList(from, Math.min(from + CHUNK, orders.size()));
                JsonNode res = playAutoApiClient.setInvoice(
                        cred.accessToken(), cred.apiKey(), part, overwrite, true);
                if (res == null || !res.isArray()) {
                    // 응답을 못 읽으면 보낸 건을 전부 실패로 둔다. 성공으로 넘기면 조용히 빠진다.
                    for (Map<String, String> o : part) {
                        failed.add(Map.of("bundle_no", o.get("bundle_no"), "message", "플레이오토 응답을 읽지 못했습니다."));
                    }
                    continue;
                }
                for (JsonNode n : res) {
                    if (isSuccess(n)) {
                        success++;
                    } else {
                        failed.add(Map.of(
                                "bundle_no", n.path("bundle_no").asText(""),
                                "message", reason(n)));
                    }
                }
            }
        }

        log.info("[3PL] 송장 등록 요청 {}건 / 성공 {}건 / 실패 {}건 / 건너뜀 {}건",
                orders.size(), success, failed.size(), skipped.size());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("sent", orders.size());
        out.put("success", success);
        out.put("failed", failed);
        out.put("skipped", skipped);
        return out;
    }

    private boolean isSuccess(JsonNode n) {
        JsonNode r = n.path("result");
        if (r.isBoolean()) return r.asBoolean();
        String t = r.asText("");
        return "성공".equals(t) || "true".equalsIgnoreCase(t);
    }

    /** 실패 사유는 message 로도 messages 배열로도 온다. 둘 다 받는다. */
    private String reason(JsonNode n) {
        JsonNode many = n.path("messages");
        if (many.isArray() && many.size() > 0) {
            List<String> parts = new ArrayList<>();
            many.forEach(m -> parts.add(m.asText("")));
            return String.join(" / ", parts);
        }
        String one = n.path("message").asText("");
        if (!one.isBlank()) return one;
        String code = n.path("error_code").asText("");
        return code.isBlank() ? "사유 없음" : code;
    }

    private String trim(String v) {
        return v == null ? "" : v.trim();
    }
}
