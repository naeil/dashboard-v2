package naeil.dashboard.controller;

import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import naeil.dashboard.dto.AuthUser;
import naeil.dashboard.service.AuthService;
import naeil.dashboard.service.GroupBuyOrderSyncService;
import naeil.dashboard.service.GroupBuyPartnerService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/** 공구 파트너 정산 — 내부용(로그인 필요). 파트너 등록, 적립 입력, 지급 요청 처리. */
@RestController
@RequestMapping("/api/group-buy-partners")
@RequiredArgsConstructor
public class GroupBuyPartnerController {

    private static final Long DEFAULT_COMPANY_ID = 1L;

    private final GroupBuyPartnerService service;
    private final GroupBuyOrderSyncService syncService;

    private String user(HttpServletRequest request) {
        Object name = request.getAttribute(AuthService.AUTHENTICATED_USERNAME_ATTR);
        return name == null ? null : String.valueOf(name);
    }

    /** 수수료율 수정 권한을 가릴 때 쓴다. 역할을 못 읽으면 가장 낮은 권한으로 본다. */
    private String role(HttpServletRequest request) {
        Object attr = request.getAttribute(AuthService.AUTHENTICATED_USER_ATTR);
        if (attr instanceof AuthUser authUser && authUser.role() != null) return authUser.role();
        Object raw = request.getAttribute(AuthService.AUTHENTICATED_ROLE_ATTR);
        return raw == null ? "EMPLOYEE" : String.valueOf(raw);
    }

    private static LocalDate day(String value) {
        if (value == null || value.isBlank()) return null;
        try { return LocalDate.parse(value.trim()); }
        catch (Exception e) { return null; }
    }

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> list() {
        return ResponseEntity.ok(service.listPartners(DEFAULT_COMPANY_ID));
    }

    /** 파트너를 고르기 전 오른쪽 칸에 띄울 전체 매출 현황. */
    @GetMapping("/summary")
    public ResponseEntity<Map<String, Object>> summary() {
        return ResponseEntity.ok(service.summary(DEFAULT_COMPANY_ID));
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(@RequestBody Map<String, Object> body) {
        return ResponseEntity.ok(service.createPartner(DEFAULT_COMPANY_ID, body));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> update(@PathVariable Long id,
                                                      @RequestBody Map<String, Object> body,
                                                      HttpServletRequest request) {
        return ResponseEntity.ok(
                service.updatePartner(DEFAULT_COMPANY_ID, id, body, role(request), user(request)));
    }

    /** 수수료율 변경 기록. */
    @GetMapping("/{id}/rate-changes")
    public ResponseEntity<List<Map<String, Object>>> rateChanges(@PathVariable Long id) {
        return ResponseEntity.ok(service.listRateChanges(DEFAULT_COMPANY_ID, id));
    }

    @PostMapping("/{id}/token")
    public ResponseEntity<Map<String, Object>> regenerate(@PathVariable Long id) {
        return ResponseEntity.ok(service.regenerateToken(DEFAULT_COMPANY_ID, id));
    }

    /** 플레이오토 주문에서 이 파트너 판매분을 지금 바로 다시 끌어온다. */
    @PostMapping("/{id}/sync")
    public ResponseEntity<Map<String, Object>> sync(@PathVariable Long id,
                                                    @RequestParam(required = false) String from,
                                                    @RequestParam(required = false) String to) {
        return ResponseEntity.ok(syncService.syncPartner(id, day(from), day(to)));
    }

    /** 자동 집계로 들어온 주문 원본. 금액이 왜 이렇게 나왔는지 날짜로 대조할 때 본다. */
    @GetMapping("/{id}/orders")
    public ResponseEntity<List<Map<String, Object>>> orders(@PathVariable Long id,
                                                            @RequestParam(required = false) String from,
                                                            @RequestParam(required = false) String to) {
        return ResponseEntity.ok(syncService.listOrders(id, day(from), day(to)));
    }

    @GetMapping("/{id}/commissions")
    public ResponseEntity<List<Map<String, Object>>> commissions(@PathVariable Long id) {
        return ResponseEntity.ok(service.listCommissions(id));
    }

    @PostMapping("/{id}/commissions")
    public ResponseEntity<Map<String, Object>> addCommission(@PathVariable Long id,
                                                             @RequestBody Map<String, Object> body,
                                                             HttpServletRequest request) {
        return ResponseEntity.ok(service.addCommission(DEFAULT_COMPANY_ID, id, body, user(request)));
    }

    @PatchMapping("/commissions/{commissionId}")
    public ResponseEntity<Map<String, Object>> commissionStatus(@PathVariable Long commissionId,
                                                                @RequestBody Map<String, Object> body) {
        service.updateCommissionStatus(DEFAULT_COMPANY_ID, commissionId, String.valueOf(body.get("status")));
        return ResponseEntity.ok(Map.of("message", "저장되었습니다."));
    }

    @DeleteMapping("/commissions/{commissionId}")
    public ResponseEntity<Map<String, Object>> deleteCommission(@PathVariable Long commissionId) {
        service.deleteCommission(DEFAULT_COMPANY_ID, commissionId);
        return ResponseEntity.ok(Map.of("message", "삭제되었습니다."));
    }

    @GetMapping("/payouts")
    public ResponseEntity<List<Map<String, Object>>> payouts(@RequestParam(required = false) String status) {
        return ResponseEntity.ok(service.listPayouts(DEFAULT_COMPANY_ID, status));
    }

    @PatchMapping("/payouts/{payoutId}")
    public ResponseEntity<Map<String, Object>> payoutStatus(@PathVariable Long payoutId,
                                                            @RequestBody Map<String, Object> body,
                                                            HttpServletRequest request) {
        service.updatePayoutStatus(DEFAULT_COMPANY_ID, payoutId,
                String.valueOf(body.get("status")),
                body.get("note") == null ? null : String.valueOf(body.get("note")),
                user(request));
        return ResponseEntity.ok(Map.of("message", "저장되었습니다."));
    }

    /** 내부 화면에서 외부용 페이지를 그대로 미리 볼 때 사용한다. */
    @GetMapping("/{id}/preview")
    public ResponseEntity<Map<String, Object>> preview(@PathVariable Long id) {
        Map<String, Object> partner = service.getPartner(DEFAULT_COMPANY_ID, id);
        return ResponseEntity.ok(service.portal(String.valueOf(partner.get("access_token"))));
    }
}
