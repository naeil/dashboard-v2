package naeil.dashboard.controller;

import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import naeil.dashboard.common.exception.CustomException;
import naeil.dashboard.dto.AuthUser;
import naeil.dashboard.dto.UserRole;
import naeil.dashboard.service.AgentActivityService;
import naeil.dashboard.service.AgentWorkService;
import naeil.dashboard.service.AgentMonitorService;
import naeil.dashboard.service.AuthService;
import naeil.dashboard.service.ThreePlDispatchService;
import naeil.dashboard.service.ThreePlInvoiceRegistrar;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * AI 에이전트 활동 패널 API.
 * - /api/agent/ingest/** : 회사 PC 에이전트 전용 (JWT 대신 X-Agent-Key, AuthInterceptor 화이트리스트)
 * - /api/agent/activities/** : 로그인 사용자용 조회 · 승인/반려
 */
@RestController
@RequestMapping("/api/agent")
@RequiredArgsConstructor
public class AgentActivityController {

    private static final Long COMPANY = 1L;
    private static final String KEY_HEADER = "X-Agent-Key";

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    private final AgentActivityService agentActivityService;
    private final AgentWorkService agentWorkService;
    private final AuthService authService;
    private final AgentMonitorService agentMonitorService;
    private final ThreePlInvoiceRegistrar threePlInvoiceRegistrar;
    private final ThreePlDispatchService threePlDispatchService;

    // ===== 에이전트 =====

    @PostMapping("/ingest/activities")
    public ResponseEntity<Map<String, Object>> create(
            @RequestHeader(value = KEY_HEADER, required = false) String key,
            @RequestBody Map<String, Object> body) {
        AgentActivityService.KeyRole role = agentActivityService.resolveKey(key);
        return ResponseEntity.ok(agentActivityService.create(COMPANY, body, role));
    }

    @PatchMapping("/ingest/activities/{id}")
    public ResponseEntity<Map<String, Object>> update(
            @RequestHeader(value = KEY_HEADER, required = false) String key,
            @PathVariable Long id,
            @RequestBody Map<String, Object> body) {
        agentActivityService.requireAgentKey(key);
        return ResponseEntity.ok(agentActivityService.agentUpdate(COMPANY, id, body));
    }

    /**
     * 발주처 명단을 회사 PC 메일 수신기에 내려준다.
     *
     * 12/16 대표 지시로 명단을 대시보드에서 관리하게 되었다. 수신기는 이걸 받아 파일로 남겨 두고,
     * 서버에 못 닿는 날에는 마지막으로 받아둔 파일로 계속 돈다.
     */
    @GetMapping("/ingest/po-partners")
    public ResponseEntity<Map<String, Object>> poPartners(
            @RequestHeader(value = KEY_HEADER, required = false) String key) {
        agentActivityService.requireAgentKey(key);
        List<Map<String, Object>> rows = threePlDispatchService.listPartners(COMPANY, true);
        return ResponseEntity.ok(Map.of("count", rows.size(), "partners", rows));
    }

    /**
     * 3PL 이 회신한 송장번호를 플레이오토에 등록한다. 회사 PC 에이전트가 호출한다.
     *
     * 플레이오토 키는 서버에만 둔다. 에이전트는 묶음번호와 송장번호만 올린다.
     * body: { "rows": [ { "bundle_no": "...", "invoice_no": "...", "carr_no": "4" } ], "overwrite": false }
     */
    @PostMapping("/ingest/3pl-invoices")
    public ResponseEntity<Map<String, Object>> registerThreePlInvoices(
            @RequestHeader(value = KEY_HEADER, required = false) String key,
            @RequestBody Map<String, Object> body) {
        agentActivityService.requireAgentKey(key);

        Object raw = body.get("rows");
        if (!(raw instanceof List<?> list) || list.isEmpty()) {
            throw new CustomException(400, "등록할 송장이 없습니다.");
        }
        List<Map<String, String>> rows = new ArrayList<>();
        for (Object item : list) {
            if (!(item instanceof Map<?, ?> m)) continue;
            Map<String, String> one = new HashMap<>();
            m.forEach((k, v) -> one.put(String.valueOf(k), v == null ? "" : String.valueOf(v)));
            rows.add(one);
        }

        boolean overwrite = Boolean.TRUE.equals(body.get("overwrite"));
        return ResponseEntity.ok(threePlInvoiceRegistrar.register(COMPANY, rows, overwrite));
    }

    @PostMapping("/ingest/heartbeat")
    public ResponseEntity<Map<String, Object>> heartbeat(
            @RequestHeader(value = KEY_HEADER, required = false) String key,
            @RequestBody Map<String, Object> body) {
        agentActivityService.resolveKey(key);
        agentActivityService.heartbeat(COMPANY, body);
        return ResponseEntity.ok(Map.of("success", true));
    }

    /** AI 관제실 보드에 업무 현황 스냅샷을 올린다 — 운영·관제 키 모두 허용. */
    @PostMapping("/ingest/board")
    public ResponseEntity<Map<String, Object>> board(
            @RequestHeader(value = KEY_HEADER, required = false) String key,
            @RequestBody Map<String, Object> body) {
        agentActivityService.resolveKey(key);
        agentActivityService.board(COMPANY, body);
        return ResponseEntity.ok(Map.of("success", true));
    }

    /** 관제용 상태 요약(읽기 전용) — 운영·관제 키 모두 허용. */
    @GetMapping("/ingest/status-summary")
    public ResponseEntity<Map<String, Object>> statusSummary(
            @RequestHeader(value = KEY_HEADER, required = false) String key) {
        agentActivityService.resolveKey(key);
        return ResponseEntity.ok(agentMonitorService.statusSummary(COMPANY));
    }

    @GetMapping("/ingest/decisions")
    public ResponseEntity<List<Map<String, Object>>> decisions(
            @RequestHeader(value = KEY_HEADER, required = false) String key,
            @RequestParam(required = false) String agentName) {
        agentActivityService.requireAgentKey(key);
        return ResponseEntity.ok(agentActivityService.pendingDecisions(COMPANY, agentName));
    }

    @GetMapping("/ingest/work-context")
    public ResponseEntity<Map<String, Object>> workContext(
            @RequestHeader(value = KEY_HEADER, required = false) String key,
            @RequestParam(required = false) String date) {
        agentActivityService.requireAgentKey(key);
        LocalDate target = date == null || date.isBlank() ? LocalDate.now(SEOUL) : LocalDate.parse(date);
        return ResponseEntity.ok(agentWorkService.workContext(COMPANY, target));
    }

    @PostMapping("/ingest/work-directives")
    public ResponseEntity<Map<String, Object>> createDirective(
            @RequestHeader(value = KEY_HEADER, required = false) String key,
            @RequestBody Map<String, Object> body) {
        agentActivityService.requireAgentKey(key);
        return ResponseEntity.ok(agentWorkService.createDirective(COMPANY, body));
    }

    // ===== 사용자 =====

    @GetMapping("/activities")
    public ResponseEntity<Map<String, Object>> overview(@RequestParam(defaultValue = "50") int limit) {
        return ResponseEntity.ok(agentActivityService.overview(COMPANY, limit));
    }

    /** AI 관제실 화면: 운영·관제 현황과 그래프 데이터. 직원도 실시간으로 봐야 해서 로그인 사용자 전체에 연다(승인·반려는 여전히 매니저 이상). */
    @GetMapping("/control-room")
    public ResponseEntity<Map<String, Object>> controlRoom() {
        return ResponseEntity.ok(agentMonitorService.controlRoom(COMPANY));
    }

    @PostMapping("/activities/{id}/approve")
    public ResponseEntity<Map<String, Object>> approve(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        AuthUser actor = requireUser(request);
        return ResponseEntity.ok(agentActivityService.decide(COMPANY, id, true, comment(body), actor.username()));
    }

    @PostMapping("/activities/{id}/reject")
    public ResponseEntity<Map<String, Object>> reject(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        AuthUser actor = requireUser(request);
        return ResponseEntity.ok(agentActivityService.decide(COMPANY, id, false, comment(body), actor.username()));
    }

    /** 직접 처리: 담당자가 맡아 처리하고 에이전트는 실행하지 않는다. */
    @PostMapping("/activities/{id}/handle")
    public ResponseEntity<Map<String, Object>> handle(
            @PathVariable Long id,
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        AuthUser actor = requireUser(request);
        return ResponseEntity.ok(agentActivityService.handleDirectly(COMPANY, id, comment(body), actor.username()));
    }

    /** 승인·반려·직접 처리는 로그인한 직원 누구나 할 수 있다(대표 지시: 실무진도 판단해서 처리). 누가 결정했는지는 decided_by로 남는다. */
    private AuthUser requireUser(HttpServletRequest request) {
        AuthUser actor = (AuthUser) request.getAttribute(AuthService.AUTHENTICATED_USER_ATTR);
        if (actor == null) throw new CustomException(401, "로그인이 필요합니다.");
        return actor;
    }

    private static String comment(Map<String, Object> body) {
        return body == null || body.get("comment") == null ? null : String.valueOf(body.get("comment"));
    }
}
