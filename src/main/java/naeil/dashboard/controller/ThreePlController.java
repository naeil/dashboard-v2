package naeil.dashboard.controller;

import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import naeil.dashboard.common.exception.CustomException;
import naeil.dashboard.dto.AuthUser;
import naeil.dashboard.dto.UserRole;
import naeil.dashboard.service.AuthService;
import naeil.dashboard.service.ThreePlDispatchService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 3PL 출고 자동화 API (Phase 1).
 * 대표·관리자만 본다. 출고 파일에 고객 주소와 연락처가 들어가므로 직원 계정에는 열지 않는다.
 */
@RestController
@RequestMapping("/api/executive/3pl")
@RequiredArgsConstructor
public class ThreePlController {

    private final ThreePlDispatchService threePlDispatchService;

    @GetMapping("/dashboard")
    public ResponseEntity<Map<String, Object>> dashboard(
            @RequestParam(defaultValue = "1") Long companyId, HttpServletRequest request) {
        requireManagerOrExecutive(request);
        return ResponseEntity.ok(threePlDispatchService.getDashboard(companyId));
    }

    /** 지금 만들기. 날짜를 주지 않으면 오늘 주문으로 만든다. */
    @PostMapping("/generate")
    public ResponseEntity<Map<String, Object>> generate(
            @RequestParam(defaultValue = "1") Long companyId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            HttpServletRequest request) {
        requireManagerOrExecutive(request);
        return ResponseEntity.ok(threePlDispatchService.generateDispatch(companyId, date));
    }

    @GetMapping("/download/{id}")
    public ResponseEntity<byte[]> download(
            @PathVariable Long id,
            @RequestParam(defaultValue = "1") Long companyId,
            HttpServletRequest request) {
        requireManagerOrExecutive(request);
        Map<String, Object> file = threePlDispatchService.getFile(companyId, id);
        String name = String.valueOf(file.get("file_name"));
        byte[] bytes = (byte[]) file.get("file_bytes");
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"" + encodeFileName(name) + "\"")
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .body(bytes);
    }

    // ===== 품목 보관구분 마스터 =====

    @GetMapping("/zones")
    public ResponseEntity<List<Map<String, Object>>> zones(
            @RequestParam(defaultValue = "1") Long companyId, HttpServletRequest request) {
        requireManagerOrExecutive(request);
        return ResponseEntity.ok(threePlDispatchService.listZones(companyId));
    }

    @PostMapping("/zones")
    public ResponseEntity<Map<String, Object>> saveZone(
            @RequestParam(defaultValue = "1") Long companyId,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        requireManagerOrExecutive(request);
        String itemName = body == null ? null : String.valueOf(body.get("itemName"));
        String zone = body == null ? null : String.valueOf(body.get("zone"));
        return ResponseEntity.ok(threePlDispatchService.saveZone(companyId, itemName, zone));
    }

    @DeleteMapping("/zones/{id}")
    public ResponseEntity<Map<String, Object>> deleteZone(
            @PathVariable Long id,
            @RequestParam(defaultValue = "1") Long companyId,
            HttpServletRequest request) {
        requireManagerOrExecutive(request);
        threePlDispatchService.deleteZone(companyId, id);
        return ResponseEntity.ok(Map.of("success", true));
    }

    // ===== 권한 =====

    private void requireManagerOrExecutive(HttpServletRequest request) {
        AuthUser user = (AuthUser) request.getAttribute(AuthService.AUTHENTICATED_USER_ATTR);
        if (user == null) {
            throw new CustomException(401, "로그인이 필요합니다.");
        }
        UserRole role = UserRole.from(user.role());
        if (role != UserRole.EXECUTIVE && role != UserRole.MANAGER) {
            throw new CustomException(403, "3PL 출고는 대표·관리자만 볼 수 있습니다.");
        }
    }

    /** 한글 파일명이 깨지지 않게. */
    private String encodeFileName(String name) {
        return java.net.URLEncoder.encode(name, java.nio.charset.StandardCharsets.UTF_8).replace("+", "%20");
    }

    // ===== 발주처 명단 =====

    @GetMapping("/partners")
    public ResponseEntity<List<Map<String, Object>>> partners(
            @RequestParam(defaultValue = "1") Long companyId, HttpServletRequest request) {
        requireManagerOrExecutive(request);
        return ResponseEntity.ok(threePlDispatchService.listPartners(companyId, false));
    }

    @PostMapping("/partners")
    public ResponseEntity<Map<String, Object>> savePartner(
            @RequestParam(defaultValue = "1") Long companyId,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        requireManagerOrExecutive(request);
        String brand = body == null ? null : str(body.get("brand"));
        String email = body == null ? null : str(body.get("email"));
        String note = body == null ? null : str(body.get("note"));
        return ResponseEntity.ok(threePlDispatchService.savePartner(companyId, brand, email, note));
    }

    @DeleteMapping("/partners/{id}")
    public ResponseEntity<Map<String, Object>> deletePartner(
            @PathVariable Long id,
            @RequestParam(defaultValue = "1") Long companyId,
            HttpServletRequest request) {
        requireManagerOrExecutive(request);
        threePlDispatchService.deletePartner(companyId, id);
        return ResponseEntity.ok(Map.of("success", true));
    }

    @PostMapping("/partners/{id}/active")
    public ResponseEntity<Map<String, Object>> setPartnerActive(
            @PathVariable Long id,
            @RequestParam(defaultValue = "1") Long companyId,
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        requireManagerOrExecutive(request);
        boolean active = !Boolean.FALSE.equals(body == null ? null : body.get("active"));
        threePlDispatchService.setPartnerActive(companyId, id, active);
        return ResponseEntity.ok(Map.of("success", true, "active", active));
    }

    private String str(Object v) {
        return v == null ? null : String.valueOf(v);
    }
}
