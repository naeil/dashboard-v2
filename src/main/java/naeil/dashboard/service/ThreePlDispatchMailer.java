package naeil.dashboard.service;

import jakarta.mail.internet.MimeMessage;
import java.time.LocalDate;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

/**
 * 만들어 둔 3PL 출고 파일을 메일로 보낸다.
 *
 * 12/16 대표 지시: 주문 마감 13:30, 3PL 접수 마감 14:00. 사람이 그 28분 안에 받아서 넘겨야 하는 구조라
 * 담당자가 자리에 없으면 하루치 출고가 통째로 밀린다. 그래서 파일을 자동으로 메일에 실어 보낸다.
 *
 * 받는 사람은 기본값이 사내 주소다. 3PL 로 직접 보내려면 코드가 아니라 환경변수 APP_THREEPL_MAIL_TO 를 바꾼다.
 * 외부(3PL)로 바꾸는 것은 대표 승인이 있을 때만 한다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ThreePlDispatchMailer {

    private final JdbcTemplate jdbcTemplate;

    @Autowired(required = false)
    private JavaMailSender mailSender;

    @Value("${app.mail.from:noreply@naeil.com}")
    private String mailFrom;

    /**
     * 12/16 대표 승인: 3PL 에 직접 보낸다. 사람이 전달하는 단계를 없앤다.
     * 되돌릴 때는 환경변수 app.threepl.mail-to 를 사내 주소로 바꾸면 코드 수정 없이 돌아간다.
     */
    @Value("${app.threepl.mail-to:J85980059@nate.com}")
    private String mailTo;

    /**
     * 12/16 대표 지시: 이 메일만은 Robert·global.sales·planab 를 빼고 이수현·한은엽 매니저만 참조로 넣는다.
     * 해외 영업 메일이 아니라 국내 출고 실무 메일이라 그렇다.
     * (11/24·12/11 의 "모든 메일에 네 개 주소 참조"는 대외 발송 메일 기준이며, 여기서는 대표가 따로 지시했다.)
     * 받는 사람과 겹치는 주소는 아래에서 뺀다.
     *
     * 12/16 수신처를 3PL 로 바꾸면서 highfree 를 참조에 넣었다. 사외로 나가는 메일이 되었으므로
     * 무엇이 나갔는지 대표가 받은메일함에서 바로 볼 수 있어야 한다.
     */
    @Value("${app.threepl.mail-cc:highfree@highfree.co.kr,shl@highfree.co.kr,eyh@highfree.co.kr}")
    private String mailCc;

    /**
     * @return 보냈으면 true. 메일 설정이 없거나 파일이 없으면 false (예외를 던지지 않는다 — 파일 생성까지는 이미 끝났다)
     */
    public boolean send(Long dispatchId) {
        if (mailSender == null) {
            log.warn("[3PL Mail] 메일 설정(spring.mail)이 없어 발송을 건너뜁니다. dispatchId={}", dispatchId);
            return false;
        }
        Map<String, Object> row;
        try {
            row = jdbcTemplate.queryForMap("""
                    SELECT dispatch_date, file_name, file_bytes, total_cnt, danbaek_cnt, cold_cnt, room_cnt,
                           check_cnt, excluded_naver, excluded_oliveyoung, top_products
                      FROM three_pl_dispatch WHERE id = ?
                    """, dispatchId);
        } catch (Exception e) {
            log.error("[3PL Mail] 출고 기록을 찾지 못했습니다. dispatchId={}", dispatchId, e);
            return false;
        }

        byte[] file = (byte[]) row.get("file_bytes");
        String fileName = (String) row.get("file_name");
        if (file == null || file.length == 0) {
            log.warn("[3PL Mail] 첨부할 파일이 비어 있어 발송하지 않습니다. dispatchId={}", dispatchId);
            return false;
        }

        LocalDate date = toLocalDate(row.get("dispatch_date"));
        int danbaek = num(row.get("danbaek_cnt"));
        int cold = num(row.get("cold_cnt"));
        int room = num(row.get("room_cnt"));
        int check = num(row.get("check_cnt"));
        int target = danbaek + cold + room;

        // 12/16 대표 지시: 제목에 년도·월·일·시간을 넣는다.
        String stamp = date + " " + java.time.LocalTime.now().format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"));
        String subject = String.format("[하이프리] [%s] 3PL 출고 요청 (총 %d건)%s",
                stamp, target, check > 0 ? " / 확인필요 " + check + "건" : "");

        StringBuilder b = new StringBuilder();
        b.append("안녕하세요. 하이프리입니다.\n\n");
        b.append(String.format("%d월 %d일 출고 요청 건 전달드립니다. (기준 시각 %s)\n\n",
                date.getMonthValue(), date.getDayOfMonth(), stamp));
        b.append("- 출고 대상: ").append(target).append("건\n");
        b.append("  · 단백깡: ").append(danbaek).append("건\n");
        b.append("  · 냉동: ").append(cold).append("건\n");
        b.append("  · 상온: ").append(room).append("건\n");
        if (check > 0) {
            b.append("- 확인필요: ").append(check).append("건 (첨부 '확인필요' 시트, 창고 미지정 품목)\n");
        }
        // 12/16 수신처를 3PL 로 바꾸면서 수집 주문수와 채널별 제외 건수를 뺐다.
        // 거래처가 알아야 할 정보가 아니고, 우리 채널 구성이 그대로 드러난다.
        // 같은 수치는 대시보드 3PL 화면에서 우리끼리 본다.
        b.append("\n");
        // 12/16 대표 지시: 본문에 상품별 건수를 적는다.
        String products = productLines(row.get("top_products"));
        if (!products.isEmpty()) {
            b.append("\n[상품별 수량]\n").append(products).append("\n");
        }

        b.append("자세한 내역은 첨부 파일을 확인해 주시기 바랍니다.\n\n");
        b.append("감사합니다.\n(주)내일그룹 하이프리\n");

        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
            helper.setFrom(mailFrom);
            helper.setTo(mailTo);
            String[] cc = java.util.Arrays.stream(mailCc.split(","))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty() && !s.equalsIgnoreCase(mailTo.trim()))
                    .toArray(String[]::new);
            if (cc.length > 0) {
                helper.setCc(cc);
            }
            helper.setSubject(subject);
            helper.setText(b.toString(), false);
            helper.addAttachment(fileName, new ByteArrayResource(file));
            mailSender.send(message);

            jdbcTemplate.update("UPDATE three_pl_dispatch SET email_sent_at = now(), status = 'SENT' WHERE id = ?", dispatchId);
            log.info("[3PL Mail] 발송 완료 -> {} : {}", mailTo, subject);
            return true;
        } catch (Exception e) {
            log.error("[3PL Mail] 발송 실패 dispatchId={} to={}", dispatchId, mailTo, e);
            return false;
        }
    }

    private static int num(Object o) {
        return o instanceof Number n ? n.intValue() : 0;
    }

    /** 드라이버에 따라 java.sql.Date 로도 LocalDate 로도 온다. */
    private static LocalDate toLocalDate(Object o) {
        if (o instanceof LocalDate d) {
            return d;
        }
        if (o instanceof java.sql.Date d) {
            return d.toLocalDate();
        }
        return LocalDate.now();
    }

    /** three_pl_dispatch.top_products (JSON 배열) → "  · 단백깡 새우갈릭깡 (단백깡) : 32개" 줄 목록. */
    private String productLines(Object json) {
        if (json == null) {
            return "";
        }
        try {
            com.fasterxml.jackson.databind.JsonNode arr =
                    new com.fasterxml.jackson.databind.ObjectMapper().readTree(json.toString());
            if (!arr.isArray() || arr.isEmpty()) {
                return "";
            }
            StringBuilder s = new StringBuilder();
            for (com.fasterxml.jackson.databind.JsonNode n : arr) {
                String name = n.path("name").asText("");
                if (name.isBlank()) {
                    continue;
                }
                String zone = n.path("zone").asText("");
                s.append("  · ").append(name);
                if (!zone.isBlank() && !"null".equals(zone)) {
                    s.append(" (").append(zone).append(")");
                }
                s.append(" : ").append(n.path("qty").asLong(0)).append("개\n");
            }
            return s.toString();
        } catch (Exception e) {
            log.warn("[3PL Mail] 상품별 수량을 읽지 못했습니다. 본문에서 생략합니다.", e);
            return "";
        }
    }
}
