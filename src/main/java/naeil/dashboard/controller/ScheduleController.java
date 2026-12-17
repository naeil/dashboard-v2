package naeil.dashboard.controller;

import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import naeil.dashboard.dto.AuthUser;
import naeil.dashboard.entity.MeetingNote;
import naeil.dashboard.entity.ScheduleEntry;
import naeil.dashboard.service.AuthService;
import naeil.dashboard.service.ScheduleParseService;
import naeil.dashboard.service.ScheduleService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 일정 · 회의 관리 API (로그인 사용자용). 대표 · 관리자 · 직원 모두 들어온다.
 * 누가 무엇을 보고 고칠 수 있는지는 ScheduleService.Viewer 가 판단한다.
 * 에이전트가 기록하는 입구는 ScheduleIngestController (/api/agent/ingest/schedule).
 * 추가 전용 컨트롤러.
 */
@RestController
@RequestMapping("/api/schedules")
@RequiredArgsConstructor
public class ScheduleController {

    private final ScheduleService scheduleService;
    private final ScheduleParseService scheduleParseService;

    private static LocalDate parse(String value) {
        return (value == null || value.isBlank()) ? null : LocalDate.parse(value.trim());
    }

    private static ScheduleService.Viewer viewer(HttpServletRequest request) {
        AuthUser user = (AuthUser) request.getAttribute(AuthService.AUTHENTICATED_USER_ATTR);
        return ScheduleService.viewerOf(user);
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> getSchedules(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to) {
        return ResponseEntity.ok(
                scheduleService.getSchedules(companyId, parse(from), parse(to), viewer(request)));
    }

    @PostMapping
    public ResponseEntity<ScheduleEntry> createSchedule(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @RequestBody Map<String, Object> body) {
        return ResponseEntity.ok(scheduleService.createSchedule(companyId, viewer(request), body));
    }

    /**
     * 한 줄로 친 말을 일정 초안으로 쪼개 돌려준다. 저장하지 않는다.
     * 사람이 화면에서 확인하고 POST /api/schedules 로 등록해야 들어간다.
     */
    @PostMapping("/parse")
    public ResponseEntity<Map<String, Object>> parseSchedule(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @RequestBody Map<String, Object> body) {
        viewer(request); // 로그인 확인만 한다. 해석 결과는 누구에게나 같다.
        Object text = body == null ? null : body.get("text");
        return ResponseEntity.ok(scheduleParseService.parse(companyId, text == null ? null : String.valueOf(text)));
    }

    @PutMapping("/{id}")
    public ResponseEntity<ScheduleEntry> updateSchedule(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @PathVariable Long id,
            @RequestBody Map<String, Object> body) {
        return ResponseEntity.ok(scheduleService.updateSchedule(companyId, id, viewer(request), body));
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<ScheduleEntry> changeStatus(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @PathVariable Long id,
            @RequestBody Map<String, String> body) {
        return ResponseEntity.ok(
                scheduleService.changeStatus(companyId, id, viewer(request), body.get("status")));
    }

    @PatchMapping("/{id}/visibility")
    public ResponseEntity<ScheduleEntry> changeVisibility(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @PathVariable Long id,
            @RequestBody Map<String, String> body) {
        return ResponseEntity.ok(
                scheduleService.changeVisibility(companyId, id, viewer(request), body.get("visibility")));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, String>> deleteSchedule(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @PathVariable Long id) {
        scheduleService.deleteSchedule(companyId, id, viewer(request));
        return ResponseEntity.ok(Map.of("message", "deleted"));
    }

    // ===== 회의록 =====

    @GetMapping("/meetings")
    public ResponseEntity<List<MeetingNote>> getMeetingNotes(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to) {
        return ResponseEntity.ok(
                scheduleService.getMeetingNotes(companyId, parse(from), parse(to), viewer(request)));
    }

    @GetMapping("/meetings/{id}")
    public ResponseEntity<Map<String, Object>> getMeetingNote(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @PathVariable Long id) {
        return ResponseEntity.ok(scheduleService.getMeetingNote(companyId, id, viewer(request)));
    }

    /**
     * 장문 회의 내용을 회의록 1건 + 일정 여러 건으로 쪼개 돌려준다. 저장하지 않는다.
     * 사람이 확인한 뒤 POST /meetings 와 POST / 로 등록해야 들어간다.
     */
    @PostMapping("/meetings/parse")
    public ResponseEntity<Map<String, Object>> parseMeeting(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @RequestBody Map<String, Object> body) {
        viewer(request); // 로그인 확인만 한다.
        Object text = body == null ? null : body.get("text");
        return ResponseEntity.ok(
                scheduleParseService.parseMeeting(companyId, text == null ? null : String.valueOf(text)));
    }

    @PostMapping("/meetings")
    public ResponseEntity<MeetingNote> createMeetingNote(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @RequestBody Map<String, Object> body) {
        return ResponseEntity.ok(scheduleService.createMeetingNote(companyId, viewer(request), body));
    }

    @PutMapping("/meetings/{id}")
    public ResponseEntity<MeetingNote> updateMeetingNote(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @PathVariable Long id,
            @RequestBody Map<String, Object> body) {
        return ResponseEntity.ok(scheduleService.updateMeetingNote(companyId, id, viewer(request), body));
    }

    @DeleteMapping("/meetings/{id}")
    public ResponseEntity<Map<String, String>> deleteMeetingNote(
            HttpServletRequest request,
            @RequestParam(defaultValue = "1") Long companyId,
            @PathVariable Long id) {
        scheduleService.deleteMeetingNote(companyId, id, viewer(request));
        return ResponseEntity.ok(Map.of("message", "deleted"));
    }
}
