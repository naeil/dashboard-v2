package naeil.dashboard.controller;

import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import naeil.dashboard.service.AuthService;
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

    private String user(HttpServletRequest request) {
        Object name = request.getAttribute(AuthService.AUTHENTICATED_USERNAME_ATTR);
        return name == null ? null : String.valueOf(name);
    }

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> list() {
        return ResponseEntity.ok(service.listPartners(DEFAULT_COMPANY_ID));
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(@RequestBody Map<String, Object> body) {
        return ResponseEntity.ok(service.createPartner(DEFAULT_COMPANY_ID, body));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> update(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        return ResponseEntity.ok(service.updatePartner(DEFAULT_COMPANY_ID, id, body));
    }

    @PostMapping("/{id}/token")
    public ResponseEntity<Map<String, Object>> regenerate(@PathVariable Long id) {
        return ResponseEntity.ok(service.regenerateToken(DEFAULT_COMPANY_ID, id));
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
