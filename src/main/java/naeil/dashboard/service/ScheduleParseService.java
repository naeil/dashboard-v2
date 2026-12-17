package naeil.dashboard.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import naeil.dashboard.common.exception.CustomException;
import naeil.dashboard.entity.AiProviderSetting;
import org.springframework.stereotype.Service;

/**
 * 직원이 친 한 줄을 일정 초안으로 쪼갠다.
 *
 * <p>여기서는 저장하지 않는다. 쪼갠 결과를 돌려줄 뿐이고, 사람이 화면에서 확인하고
 * 등록을 눌러야 {@link ScheduleService#createSchedule} 로 들어간다.
 * AI 가 날짜를 틀리는 일이 흔해서 일부러 한 단계를 둔 것이다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ScheduleParseService {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final int MAX_INPUT = 4000;
    private static final int MAX_DRAFTS = 10;
    /** 한 줄 적는 데 이보다 오래 기다리게 하지 않는다. */
    private static final int AI_DEADLINE_SECONDS = 40;

    private final AiApiClient aiApiClient;
    private final AiChatService aiChatService;
    private final ObjectMapper objectMapper = new ObjectMapper();
    // 제한 시간을 넘긴 호출은 버리고 응답한다. 버려진 작업이 쌓이지 않게 데몬 스레드로 돌린다.
    private final ExecutorService executor = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "schedule-parse");
        t.setDaemon(true);
        return t;
    });

    /**
     * @param companyId 회사
     * @param text      직원이 친 문장. "내일 2시 도울 방문" 같은 한 줄도 되고 회의 내용 전체도 된다.
     * @return success / drafts(저장 안 된 초안 목록) / model
     */
    public Map<String, Object> parse(Long companyId, String text) {
        if (text == null || text.isBlank()) {
            throw new CustomException(400, "일정 내용을 입력해 주세요.");
        }
        String input = text.trim();
        if (input.length() > MAX_INPUT) {
            input = input.substring(0, MAX_INPUT);
        }

        AiProviderSetting setting = aiChatService.firstActiveSetting(companyId);
        if (setting == null) {
            throw new CustomException(400, "활성화된 AI 인증 정보가 없습니다. [시스템 > AI 설정]에서 등록하세요.");
        }
        String model = aiChatService.resolveModel(companyId, setting.getProvider());

        String answer;
        try {
            answer = callWithDeadline(setting, model, input);
        } catch (CustomException e) {
            throw e;
        } catch (Exception e) {
            log.warn("일정 해석 실패: {}", e.getMessage());
            String msg = String.valueOf(e.getMessage());
            if (msg.contains("429") || msg.toLowerCase().contains("quota") || msg.toLowerCase().contains("rate")) {
                throw new CustomException(429, "AI 사용량 한도에 걸렸습니다. 잠시 후 다시 해 보세요.");
            }
            throw new CustomException(502, "AI 가 응답하지 않았습니다. 직접 입력해 주세요.");
        }

        List<Map<String, Object>> drafts = readDrafts(answer, input);
        if (drafts.isEmpty()) {
            throw new CustomException(422, "일정으로 읽어내지 못했습니다. 날짜와 할 일을 같이 적어 주세요. 예: 내일 오후 2시 도울 방문");
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("success", true);
        result.put("drafts", drafts);
        result.put("model", model);
        return result;
    }

    /**
     * AI 호출에 자체 제한을 건다.
     *
     * <p>AiApiClient 는 120초, 모델 목록 조회는 25초까지 기다린다. 합치면 2분이 넘는데
     * 한 줄 적자고 그만큼 기다리게 할 수는 없다. 여기서 더 짧게 끊고, 넘기면 바로 알려
     * 직접 입력으로 넘어가게 한다. 끊어도 밑에서 돌던 요청은 제 갈 길을 가지만,
     * 결과를 쓰지 않으므로 아무 데도 저장되지 않는다.
     */
    private String callWithDeadline(AiProviderSetting setting, String model, String input) {
        Future<String> future = executor.submit(() -> aiApiClient.complete(setting, model, systemPrompt(), input));
        try {
            return future.get(AI_DEADLINE_SECONDS, TimeUnit.SECONDS);
        } catch (TimeoutException e) {
            future.cancel(true);
            throw new CustomException(504,
                    "AI 가 " + AI_DEADLINE_SECONDS + "초 안에 답하지 않았습니다. 다시 눌러 보시고, 또 멈추면 일정 추가로 직접 넣어 주세요.");
        } catch (InterruptedException e) {
            future.cancel(true);
            Thread.currentThread().interrupt();
            throw new CustomException(504, "일정 해석이 중단됐습니다. 다시 시도해 주세요.");
        } catch (ExecutionException e) {
            Throwable cause = e.getCause() == null ? e : e.getCause();
            throw new IllegalStateException(cause.getMessage(), cause);
        }
    }

    /* ───────── 프롬프트 ───────── */

    private String systemPrompt() {
        LocalDate today = LocalDate.now(SEOUL);
        String weekday = today.getDayOfWeek().getDisplayName(TextStyle.FULL, Locale.KOREAN);
        return """
                너는 한국 회사의 일정 등록 보조다. 직원이 쓴 문장에서 일정을 뽑아 JSON 으로만 답한다.

                오늘은 %s (%s) 이고 시간대는 한국(Asia/Seoul) 이다.
                "내일", "모레", "이번 주 금요일", "담주 월요일" 같은 말은 모두 오늘을 기준으로 실제 날짜로 바꿔라.
                요일을 계산할 때는 반드시 오늘 요일(%s)부터 세어라.

                답은 아래 형식의 JSON 객체 하나뿐이어야 한다. 설명, 인사말, 코드블록 표시를 붙이지 마라.

                {"drafts":[{"scheduleDate":"YYYY-MM-DD","startTime":"HH:mm","endTime":"HH:mm","title":"...","detail":"...","category":"...","counterpart":"...","location":"..."}]}

                규칙:
                - scheduleDate 와 title 은 반드시 채운다. 나머지는 문장에 없으면 넣지 마라. 지어내지 마라.
                - 날짜를 전혀 알 수 없으면 그 일정은 빼라. 오늘 날짜로 때우지 마라.
                - title 은 30자 안쪽으로 짧게. 문장을 그대로 베끼지 말고 할 일만 남겨라.
                - detail 에는 금액, 수량, 담당자, 조건처럼 title 에 안 들어간 내용을 적어라.
                - category 는 다음 중 하나만 쓴다.
                  MEETING(회의), VISIT(방문), CALL(통화), DEADLINE(마감·제출), SHIPPING(발송·출고), REPORT(보고·회신대기), ETC(그 외)
                - counterpart 는 상대 회사나 사람. location 은 장소.
                - 문장에 일정이 여러 개면 여러 개로 쪼개라. 최대 %d 개.
                - 일정이 하나도 없으면 {"drafts":[]} 로 답하라.
                """.formatted(today, weekday, weekday, MAX_DRAFTS);
    }

    /* ───────── 응답 해석 ───────── */

    /** 모델이 코드블록이나 군말을 붙여도 JSON 부분만 떼어낸다. */
    private List<Map<String, Object>> readDrafts(String answer, String original) {
        List<Map<String, Object>> drafts = new ArrayList<>();
        if (answer == null || answer.isBlank()) {
            return drafts;
        }
        String json = answer.trim();
        int open = json.indexOf('{');
        int close = json.lastIndexOf('}');
        if (open < 0 || close <= open) {
            return drafts;
        }
        json = json.substring(open, close + 1);

        JsonNode root;
        try {
            root = objectMapper.readTree(json);
        } catch (Exception e) {
            log.warn("일정 해석 JSON 파싱 실패: {}", e.getMessage());
            return drafts;
        }
        JsonNode list = root.get("drafts");
        if (list == null || !list.isArray()) {
            return drafts;
        }
        for (JsonNode node : list) {
            if (drafts.size() >= MAX_DRAFTS) {
                break;
            }
            Map<String, Object> draft = toDraft(node, original);
            if (draft != null) {
                drafts.add(draft);
            }
        }
        return drafts;
    }

    /** 날짜와 제목이 성한 것만 초안으로 인정한다. */
    private Map<String, Object> toDraft(JsonNode node, String original) {
        if (node == null || !node.isObject()) {
            return null;
        }
        String date = str(node, "scheduleDate");
        String title = str(node, "title");
        if (date == null || title == null) {
            return null;
        }
        LocalDate parsed;
        try {
            parsed = LocalDate.parse(date);
        } catch (RuntimeException e) {
            return null;
        }

        Map<String, Object> draft = new LinkedHashMap<>();
        draft.put("scheduleDate", parsed.toString());
        draft.put("title", cut(title, 300));
        putIfPresent(draft, "startTime", time(node, "startTime"));
        putIfPresent(draft, "endTime", time(node, "endTime"));
        putIfPresent(draft, "detail", cut(str(node, "detail"), 2000));
        putIfPresent(draft, "counterpart", cut(str(node, "counterpart"), 200));
        putIfPresent(draft, "location", cut(str(node, "location"), 200));
        draft.put("category", category(str(node, "category")));
        // 사람이 나중에 "왜 이렇게 잡혔지" 할 때 원문을 보게 한다.
        draft.put("sourceQuote", cut(original, 1000));
        return draft;
    }

    private static final List<String> CATEGORIES =
            List.of("MEETING", "VISIT", "CALL", "DEADLINE", "SHIPPING", "REPORT", "ETC");

    private static String category(String value) {
        if (value == null) {
            return "ETC";
        }
        String upper = value.trim().toUpperCase(Locale.ROOT);
        return CATEGORIES.contains(upper) ? upper : "ETC";
    }

    /** HH:mm 으로 읽히는 것만 통과시킨다. "오후 2시" 같은 건 모델이 이미 바꿔 보냈어야 한다. */
    private static String time(JsonNode node, String field) {
        String value = str(node, field);
        if (value == null) {
            return null;
        }
        String text = value.trim();
        if (text.length() >= 8) {
            text = text.substring(0, 5);
        }
        if (!text.matches("^([01]\\d|2[0-3]):[0-5]\\d$")) {
            return null;
        }
        return text;
    }

    private static String str(JsonNode node, String field) {
        JsonNode value = node.get(field);
        if (value == null || value.isNull()) {
            return null;
        }
        String text = value.asText("").trim();
        return text.isEmpty() ? null : text;
    }

    private static String cut(String value, int max) {
        if (value == null) {
            return null;
        }
        String text = value.trim();
        if (text.isEmpty()) {
            return null;
        }
        return text.length() <= max ? text : text.substring(0, max);
    }

    private static void putIfPresent(Map<String, Object> target, String key, String value) {
        if (value != null) {
            target.put(key, value);
        }
    }
}
