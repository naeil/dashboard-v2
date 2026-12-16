package naeil.dashboard.service;

import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import naeil.dashboard.entity.IntegrationSetting;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 3PL 출고 파일 자동 생성.
 *
 * 매일 13:32(KST), 당일 출고 마감 13:30 직후에 당일 주문으로 출고 파일을 만들어 둔다.
 * 파일을 만들기만 하고 보내지는 않는다 — 메일 발송은 Phase 2 이고, 그때까지는 사람이 받아서 보낸다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ThreePlDispatchScheduler {

    private final IntegrationSettingService integrationSettingService;
    private final ThreePlDispatchService threePlDispatchService;

    // 12/16 대표 지시: 당일 출고 마감이 13:30 이다. 08:50 에 만들면 오전~마감 사이 주문이 통째로 빠진다.
    // 마감 직후에 만들어야 그날 나갈 주문이 모두 담긴다.
    @Scheduled(cron = "0 32 13 * * *", zone = "Asia/Seoul")
    public void runDailyDispatch() {
        LocalDate today = LocalDate.now();
        log.info("[3PL Scheduler] 출고 파일 자동 생성 시작: {}", today);

        for (IntegrationSetting setting : integrationSettingService.getActivePlayAutoSettings()) {
            Long companyId = setting.getCompanyId();
            try {
                threePlDispatchService.generateDispatch(companyId, today);
            } catch (Exception e) {
                // 한 회사가 실패해도 나머지는 계속 만든다.
                log.error("[3PL Scheduler] companyId={} 출고 파일 생성 실패", companyId, e);
            }
        }
        log.info("[3PL Scheduler] 출고 파일 자동 생성 완료: {}", today);
    }
}
