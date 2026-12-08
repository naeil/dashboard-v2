package naeil.dashboard.controller;

import java.util.Map;
import lombok.RequiredArgsConstructor;
import naeil.dashboard.service.GroupBuyPartnerService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * 공구 파트너 전용 페이지 — 로그인 없이 토큰 주소로 열린다.
 *
 * 토큰으로 찾은 파트너 본인의 실적만 응답한다. 목록 조회는 제공하지 않으며,
 * 계좌·주민번호 같은 민감 정보는 받지도 내보내지도 않는다.
 */
@RestController
@RequestMapping("/api/public/partner")
@RequiredArgsConstructor
public class PartnerPortalController {

    private final GroupBuyPartnerService service;

    @GetMapping("/{token}")
    public ResponseEntity<Map<String, Object>> portal(@PathVariable String token) {
        return ResponseEntity.ok(service.portal(token));
    }

    @PostMapping("/{token}/payout-request")
    public ResponseEntity<Map<String, Object>> requestPayout(@PathVariable String token) {
        return ResponseEntity.ok(service.requestPayout(token));
    }
}
