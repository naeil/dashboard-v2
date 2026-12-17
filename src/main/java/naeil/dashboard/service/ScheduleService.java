package naeil.dashboard.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import naeil.dashboard.common.exception.CustomException;
import naeil.dashboard.dto.AuthUser;
import naeil.dashboard.dto.UserRole;
import naeil.dashboard.entity.MeetingNote;
import naeil.dashboard.entity.ScheduleEntry;
import naeil.dashboard.repository.MeetingNoteRepository;
import naeil.dashboard.repository.ScheduleEntryRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 일정 · 회의 관리 서비스.
 * 대표가 말한 내용 / 회의에서 나온 내용을 근거와 함께 일정으로 남기고 추적한다.
 *
 * 공개 범위 (2026-12-16 대표 결정):
 *   - 기본은 전사 공개(ALL). 민감한 건만 비공개(EXEC)로 돌린다.
 *   - 비공개는 대표·관리자만 보고, 비공개로 돌리는 것도 대표·관리자만 할 수 있다.
 *   - 고치고 지우는 것은 본인이 만든 것만. 대표·관리자는 전부 가능.
 *
 * 추가 전용 서비스이며 기존 기능에 영향 없음.
 */
@Service
@RequiredArgsConstructor
public class ScheduleService {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    private static final List<String> CATEGORIES =
            List.of("MEETING", "VISIT", "CALL", "DEADLINE", "SHIPPING", "REPORT", "ETC");
    private static final List<String> STATUSES =
            List.of("PLANNED", "DONE", "HOLD", "CANCELED");
    private static final List<String> SOURCES =
            List.of("CEO", "MEETING", "AGENT", "MANUAL");
    private static final List<String> VISIBILITIES = List.of("ALL", "EXEC");

    private static final List<String> SEE_EVERYTHING = List.of("ALL", "EXEC");
    private static final List<String> SEE_PUBLIC_ONLY = List.of("ALL");

    private final ScheduleEntryRepository scheduleEntryRepository;
    private final MeetingNoteRepository meetingNoteRepository;

    // ===== 보는 사람 =====

    /** 로그인한 사람. 에이전트가 쓸 때는 agent() 를 쓴다. */
    public record Viewer(String username, String displayName, boolean privileged) {

        public List<String> visibilities() {
            return privileged ? SEE_EVERYTHING : SEE_PUBLIC_ONLY;
        }

        public boolean canSee(String visibility) {
            return privileged || !"EXEC".equals(visibility);
        }

        public boolean owns(String createdBy) {
            return username != null && !username.isBlank() && username.equals(createdBy);
        }
    }

    public static Viewer viewerOf(AuthUser user) {
        if (user == null) {
            throw new CustomException(401, "로그인이 필요합니다.");
        }
        UserRole role = UserRole.from(user.role());
        boolean privileged = role == UserRole.EXECUTIVE || role == UserRole.MANAGER;
        return new Viewer(user.username(), user.displayName(), privileged);
    }

    /** 회사 PC 에이전트. 대표 대신 쓰므로 전부 볼 수 있다. */
    public static Viewer agent() {
        return new Viewer("agent", "AI 에이전트", true);
    }

    private LocalDate today() {
        return LocalDate.now(SEOUL);
    }

    // ===== 조회 =====

    /** 기간 일정 + 기한 지난 미완료 일정을 함께 돌려준다. */
    @Transactional(readOnly = true)
    public Map<String, Object> getSchedules(Long companyId, LocalDate from, LocalDate to, Viewer viewer) {
        LocalDate start = from != null ? from : today();
        LocalDate end = to != null ? to : start.plusDays(30);
        if (end.isBefore(start)) {
            LocalDate swap = start;
            start = end;
            end = swap;
        }

        List<String> vis = viewer.visibilities();
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("from", start);
        result.put("to", end);
        result.put("today", today());
        result.put("viewer", Map.of(
                "username", viewer.username() == null ? "" : viewer.username(),
                "displayName", viewer.displayName() == null ? "" : viewer.displayName(),
                "privileged", viewer.privileged()));
        result.put("entries", scheduleEntryRepository.findVisibleBetween(companyId, vis, start, end));
        result.put("overdue", scheduleEntryRepository.findVisibleOverdue(companyId, vis, today()));
        result.put("summary", summary(companyId, viewer));
        return result;
    }

    /** 화면 위쪽 요약 숫자. 보는 사람에게 보이는 것만 센다. */
    @Transactional(readOnly = true)
    public Map<String, Object> summary(Long companyId, Viewer viewer) {
        LocalDate today = today();
        List<String> vis = viewer.visibilities();
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("todayPlanned",
                scheduleEntryRepository.countVisibleByStatusOn(companyId, vis, "PLANNED", today));
        summary.put("todayDone",
                scheduleEntryRepository.countVisibleByStatusOn(companyId, vis, "DONE", today));
        summary.put("overdue", scheduleEntryRepository.countVisibleOverdue(companyId, vis, today));
        summary.put("next7days",
                scheduleEntryRepository.countVisiblePlannedBetween(companyId, vis, today, today.plusDays(7)));
        return summary;
    }

    @Transactional(readOnly = true)
    public List<MeetingNote> getMeetingNotes(Long companyId, LocalDate from, LocalDate to, Viewer viewer) {
        List<String> vis = viewer.visibilities();
        if (from == null || to == null) {
            return meetingNoteRepository.findVisible(companyId, vis);
        }
        return meetingNoteRepository.findVisibleBetween(companyId, vis, from, to);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getMeetingNote(Long companyId, Long id, Viewer viewer) {
        MeetingNote note = requireNote(companyId, id, viewer);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("note", note);
        result.put("schedules",
                scheduleEntryRepository.findVisibleByMeetingNote(companyId, viewer.visibilities(), id));
        return result;
    }

    // ===== 일정 쓰기 =====

    @Transactional
    public ScheduleEntry createSchedule(Long companyId, Viewer viewer, Map<String, Object> body) {
        ScheduleEntry entry = ScheduleEntry.builder()
                .companyId(companyId)
                .scheduleDate(parseDate(body.get("scheduleDate"), today()))
                .startTime(parseTime(body.get("startTime")))
                .endTime(parseTime(body.get("endTime")))
                .title(requireText(body.get("title"), "일정 제목"))
                .detail(trim(body.get("detail"), 2000))
                .category(oneOf(body.get("category"), CATEGORIES, "ETC"))
                .status(oneOf(body.get("status"), STATUSES, "PLANNED"))
                .owner(trim(body.get("owner"), 100))
                .counterpart(trim(body.get("counterpart"), 200))
                .location(trim(body.get("location"), 200))
                .source(oneOf(body.get("source"), SOURCES, "MANUAL"))
                .sourceQuote(trim(body.get("sourceQuote"), 1000))
                .meetingNoteId(parseLong(body.get("meetingNoteId")))
                .visibility(requestedVisibility(body.get("visibility"), viewer))
                .createdBy(trim(viewer.username(), 100))
                .createdByName(trim(viewer.displayName(), 100))
                .build();
        if ("DONE".equals(entry.getStatus())) {
            entry.setDoneAt(LocalDateTime.now(SEOUL));
        }
        return scheduleEntryRepository.save(entry);
    }

    @Transactional
    public ScheduleEntry updateSchedule(Long companyId, Long id, Viewer viewer, Map<String, Object> body) {
        ScheduleEntry entry = requireEditableSchedule(companyId, id, viewer);

        if (body.containsKey("scheduleDate")) entry.setScheduleDate(parseDate(body.get("scheduleDate"), entry.getScheduleDate()));
        if (body.containsKey("startTime")) entry.setStartTime(parseTime(body.get("startTime")));
        if (body.containsKey("endTime")) entry.setEndTime(parseTime(body.get("endTime")));
        if (body.containsKey("title")) entry.setTitle(requireText(body.get("title"), "일정 제목"));
        if (body.containsKey("detail")) entry.setDetail(trim(body.get("detail"), 2000));
        if (body.containsKey("category")) entry.setCategory(oneOf(body.get("category"), CATEGORIES, entry.getCategory()));
        if (body.containsKey("owner")) entry.setOwner(trim(body.get("owner"), 100));
        if (body.containsKey("counterpart")) entry.setCounterpart(trim(body.get("counterpart"), 200));
        if (body.containsKey("location")) entry.setLocation(trim(body.get("location"), 200));
        if (body.containsKey("sourceQuote")) entry.setSourceQuote(trim(body.get("sourceQuote"), 1000));
        if (body.containsKey("status")) applyStatus(entry, oneOf(body.get("status"), STATUSES, entry.getStatus()));
        if (body.containsKey("visibility")) {
            entry.setVisibility(requestedVisibility(body.get("visibility"), viewer));
        }

        return scheduleEntryRepository.save(entry);
    }

    @Transactional
    public ScheduleEntry changeStatus(Long companyId, Long id, Viewer viewer, String status) {
        ScheduleEntry entry = requireEditableSchedule(companyId, id, viewer);
        applyStatus(entry, oneOf(status, STATUSES, entry.getStatus()));
        return scheduleEntryRepository.save(entry);
    }

    /** 공개 / 비공개 전환. 대표·관리자만. */
    @Transactional
    public ScheduleEntry changeVisibility(Long companyId, Long id, Viewer viewer, String visibility) {
        if (!viewer.privileged()) {
            throw new CustomException(403, "공개 범위는 대표 또는 관리자만 바꿀 수 있습니다.");
        }
        ScheduleEntry entry = requireVisibleSchedule(companyId, id, viewer);
        entry.setVisibility(oneOf(visibility, VISIBILITIES, entry.getVisibility()));
        return scheduleEntryRepository.save(entry);
    }

    private void applyStatus(ScheduleEntry entry, String status) {
        entry.setStatus(status);
        entry.setDoneAt("DONE".equals(status) ? LocalDateTime.now(SEOUL) : null);
    }

    @Transactional
    public void deleteSchedule(Long companyId, Long id, Viewer viewer) {
        scheduleEntryRepository.delete(requireEditableSchedule(companyId, id, viewer));
    }

    // ===== 회의록 쓰기 =====

    @Transactional
    public MeetingNote createMeetingNote(Long companyId, Viewer viewer, Map<String, Object> body) {
        MeetingNote note = MeetingNote.builder()
                .companyId(companyId)
                .meetingDate(parseDate(body.get("meetingDate"), today()))
                .startTime(parseTime(body.get("startTime")))
                .title(requireText(body.get("title"), "회의 제목"))
                .attendees(trim(body.get("attendees"), 500))
                .summary(text(body.get("summary")))
                .content(text(body.get("content")))
                .decisions(text(body.get("decisions")))
                .source(oneOf(body.get("source"), SOURCES, "MANUAL"))
                .visibility(requestedVisibility(body.get("visibility"), viewer))
                .createdBy(trim(viewer.username(), 100))
                .createdByName(trim(viewer.displayName(), 100))
                .build();
        return meetingNoteRepository.save(note);
    }

    @Transactional
    public MeetingNote updateMeetingNote(Long companyId, Long id, Viewer viewer, Map<String, Object> body) {
        MeetingNote note = requireEditableNote(companyId, id, viewer);
        if (body.containsKey("meetingDate")) note.setMeetingDate(parseDate(body.get("meetingDate"), note.getMeetingDate()));
        if (body.containsKey("startTime")) note.setStartTime(parseTime(body.get("startTime")));
        if (body.containsKey("title")) note.setTitle(requireText(body.get("title"), "회의 제목"));
        if (body.containsKey("attendees")) note.setAttendees(trim(body.get("attendees"), 500));
        if (body.containsKey("summary")) note.setSummary(text(body.get("summary")));
        if (body.containsKey("content")) note.setContent(text(body.get("content")));
        if (body.containsKey("decisions")) note.setDecisions(text(body.get("decisions")));
        if (body.containsKey("visibility")) {
            note.setVisibility(requestedVisibility(body.get("visibility"), viewer));
        }
        return meetingNoteRepository.save(note);
    }

    @Transactional
    public void deleteMeetingNote(Long companyId, Long id, Viewer viewer) {
        MeetingNote note = requireEditableNote(companyId, id, viewer);
        List<ScheduleEntry> linked = scheduleEntryRepository
                .findAllByCompanyIdAndMeetingNoteIdOrderByScheduleDateAscIdAsc(companyId, id);
        for (ScheduleEntry entry : linked) {
            entry.setMeetingNoteId(null);
        }
        scheduleEntryRepository.saveAll(linked);
        meetingNoteRepository.delete(note);
    }

    // ===== 권한 확인 =====

    private ScheduleEntry requireVisibleSchedule(Long companyId, Long id, Viewer viewer) {
        ScheduleEntry entry = scheduleEntryRepository.findByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new CustomException(404, "일정을 찾을 수 없습니다."));
        if (!viewer.canSee(entry.getVisibility())) {
            // 숨겨진 일정의 존재 자체를 알리지 않는다.
            throw new CustomException(404, "일정을 찾을 수 없습니다.");
        }
        return entry;
    }

    private ScheduleEntry requireEditableSchedule(Long companyId, Long id, Viewer viewer) {
        ScheduleEntry entry = requireVisibleSchedule(companyId, id, viewer);
        if (!viewer.privileged() && !viewer.owns(entry.getCreatedBy())) {
            throw new CustomException(403, "본인이 등록한 일정만 고칠 수 있습니다.");
        }
        return entry;
    }

    private MeetingNote requireNote(Long companyId, Long id, Viewer viewer) {
        MeetingNote note = meetingNoteRepository.findByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new CustomException(404, "회의록을 찾을 수 없습니다."));
        if (!viewer.canSee(note.getVisibility())) {
            throw new CustomException(404, "회의록을 찾을 수 없습니다.");
        }
        return note;
    }

    private MeetingNote requireEditableNote(Long companyId, Long id, Viewer viewer) {
        MeetingNote note = requireNote(companyId, id, viewer);
        if (!viewer.privileged() && !viewer.owns(note.getCreatedBy())) {
            throw new CustomException(403, "본인이 작성한 회의록만 고칠 수 있습니다.");
        }
        return note;
    }

    /** 직원은 비공개로 만들 수 없다. 요청이 없으면 전사 공개가 기본. */
    private static String requestedVisibility(Object value, Viewer viewer) {
        String wanted = oneOf(value, VISIBILITIES, "ALL");
        if ("EXEC".equals(wanted) && !viewer.privileged()) {
            return "ALL";
        }
        return wanted;
    }

    // ===== 에이전트 기록 (회의록 + 거기서 나온 일정 한 번에) =====

    /**
     * 에이전트가 대표 발언 / 회의 내용을 받아 적을 때 쓰는 입구.
     * body.note 가 있으면 회의록을 만들고, body.schedules 의 일정들을 그 회의록에 묶는다.
     * 같은 날 같은 제목의 일정이 이미 있으면 새로 만들지 않고 건너뛴다(중복 방지).
     */
    @Transactional
    public Map<String, Object> ingest(Long companyId, Map<String, Object> body) {
        Viewer viewer = agent();

        Long noteId = null;
        Map<String, Object> noteBody = asMap(body.get("note"));
        if (noteBody != null && !noteBody.isEmpty()) {
            if (noteBody.get("source") == null) noteBody.put("source", "AGENT");
            noteId = createMeetingNote(companyId, viewer, noteBody).getId();
        }

        List<Object> raw = asList(body.get("schedules"));
        List<Long> created = new ArrayList<>();
        List<String> skipped = new ArrayList<>();

        for (Object item : raw) {
            Map<String, Object> scheduleBody = asMap(item);
            if (scheduleBody == null) continue;
            if (scheduleBody.get("title") == null || blank(scheduleBody.get("title").toString())) continue;

            if (noteId != null && scheduleBody.get("meetingNoteId") == null) {
                scheduleBody.put("meetingNoteId", noteId);
            }
            if (scheduleBody.get("source") == null) {
                scheduleBody.put("source", noteId != null ? "MEETING" : "CEO");
            }

            LocalDate date = parseDate(scheduleBody.get("scheduleDate"), today());
            String title = scheduleBody.get("title").toString().trim();
            if (duplicateExists(companyId, date, title)) {
                skipped.add(title);
                continue;
            }
            created.add(createSchedule(companyId, viewer, scheduleBody).getId());
        }

        Map<String, Object> result = new HashMap<>();
        result.put("meetingNoteId", noteId);
        result.put("createdScheduleIds", created);
        result.put("skippedDuplicates", skipped);
        return result;
    }

    /** 중복 검사는 공개 범위와 무관하게 전부 본다. 숨겨진 일정이 또 생기면 안 되기 때문. */
    private boolean duplicateExists(Long companyId, LocalDate date, String title) {
        return scheduleEntryRepository.findAllOn(companyId, date).stream()
                .anyMatch(e -> title.equalsIgnoreCase(e.getTitle() == null ? "" : e.getTitle().trim()));
    }

    // ===== 입력 정리 =====

    private static boolean blank(String value) {
        return value == null || value.trim().isEmpty();
    }

    private static String trim(Object value, int max) {
        if (value == null) return null;
        String text = value.toString().trim();
        if (text.isEmpty()) return null;
        return text.length() > max ? text.substring(0, max) : text;
    }

    private static String text(Object value) {
        if (value == null) return null;
        String out = value.toString().trim();
        return out.isEmpty() ? null : out;
    }

    private static String requireText(Object value, String label) {
        String out = trim(value, 300);
        if (out == null) throw new CustomException(400, label + "을(를) 입력해 주세요.");
        return out;
    }

    private static String oneOf(Object value, List<String> allowed, String fallback) {
        if (value == null) return fallback;
        String upper = value.toString().trim().toUpperCase();
        return allowed.contains(upper) ? upper : fallback;
    }

    private static LocalDate parseDate(Object value, LocalDate fallback) {
        if (value == null || blank(value.toString())) return fallback;
        try {
            return LocalDate.parse(value.toString().trim().substring(0, 10));
        } catch (RuntimeException e) {
            return fallback;
        }
    }

    private static LocalTime parseTime(Object value) {
        if (value == null || blank(value.toString())) return null;
        String raw = value.toString().trim();
        try {
            return LocalTime.parse(raw.length() > 5 ? raw.substring(0, 5) : raw);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static Long parseLong(Object value) {
        if (value == null || blank(value.toString())) return null;
        try {
            return Long.parseLong(value.toString().trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> asMap(Object value) {
        if (value instanceof Map<?, ?> map) {
            return new HashMap<>((Map<String, Object>) map);
        }
        return null;
    }

    @SuppressWarnings("unchecked")
    private static List<Object> asList(Object value) {
        if (value instanceof List<?> list) {
            return (List<Object>) list;
        }
        return List.of();
    }
}
