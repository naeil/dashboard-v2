package naeil.dashboard.service;

import java.time.LocalDate;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import naeil.dashboard.entity.IntegrationSetting;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 3PL 출고 파일 자동 생성.
 *
 * 매일 13:32(KST), 당일 출고 마감 13:30 직후에 당일 주문으로 출고 파일을 만들어 둔다.
 * 만든 뒤 바로 메일로 보낸다. 받는 사람 기본값은 사내 주소이고, 3PL 접수 마감 14:00 까지
 * 사람이 자리에 없어도 파일이 메일함에 와 있게 하기 위한 것이다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ThreePlDispatchScheduler {

    private final IntegrationSettingService integrationSettingService;
    private final ThreePlDispatchService threePlDispatchService;
    private final ThreePlDispatchMailer threePlDispatchMailer;

    // 12/16 대표 지시: 당일 출고 마감이 13:30 이다. 08:50 에 만들면 오전~마감 사이 주문이 통째로 빠진다.
    // 마감 직후에 만들어야 그날 나갈 주문이 모두 담긴다.
    @Scheduled(cron = "0 32 13 * * *", zone = "Asia/Seoul")
    public void runDailyDispatch() {
        LocalDate today = LocalDate.now();
        log.info("[3PL Scheduler] 출고 파일 자동 생성 시작: {}", today);

        for (IntegrationSetting setting : integrationSettingService.getActivePlayAutoSettings()) {
            Long companyId = setting.getCompanyId();
            try {
                Map<String, Object> result = threePlDispatchService.generateDispatch(companyId, today);
                Object id = result.get("id");
                if (id instanceof Number n) {
                    // 파일만 만들고 끝내면 3PL 접수 마감 14:00 까지 사람이 28분 안에 움직여야 한다. 바로 메일에 싣는다.
                    threePlDispatchMailer.send(n.longValue());
                }
            } catch (Exception e) {
                // 한 회사가 실패해도 나머지는 계속 만든다.
                log.error("[3PL Scheduler] companyId={} 출고 파일 생성 실패", companyId, e);
            }
        }
        log.info("[3PL Scheduler] 출고 파일 자동 생성 완료: {}", today);
    }
}
