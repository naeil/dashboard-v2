package naeil.dashboard.controller;

import java.util.Map;
import lombok.RequiredArgsConstructor;
import naeil.dashboard.service.AgentActivityService;
import naeil.dashboard.service.ScheduleService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 회사 PC 에이전트가 대표 발언 / 회의 내용을 일정으로 받아 적는 입구.
 * JWT 대신 X-Agent-Key 를 쓰며, 경로가 /api/agent/ingest/ 로 시작해
 * AuthInterceptor 화이트리스트(접두사 매칭)에 이미 들어간다. 화이트리스트를 새로 고칠 필요 없음.
 */
@RestController
@RequestMapping("/api/agent/ingest/schedule")
@RequiredArgsConstructor
public class ScheduleIngestController {

    private static final Long COMPANY = 1L;
    private static final String KEY_HEADER = "X-Agent-Key";

    private final ScheduleService scheduleService;
    private final AgentActivityService agentActivityService;

    @PostMapping
    public ResponseEntity<Map<String, Object>> ingest(
            @RequestHeader(value = KEY_HEADER, required = false) String key,
            @RequestBody Map<String, Object> body) {
        agentActivityService.requireAgentKey(key);
        return ResponseEntity.ok(scheduleService.ingest(COMPANY, body));
    }
}
