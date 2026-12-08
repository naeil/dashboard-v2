package naeil.dashboard.service;

import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 공구 파트너 판매 실적 자동 집계 스케줄러.
 *
 * 매일 새벽 4시 20분에 최근 90일 주문을 다시 훑는다.
 * 하루치만 보면 취소·반품으로 상태가 바뀐 지난 주문을 놓치기 때문에 기간을 넓게 잡는다.
 * 플레이오토 주문 수집(매 정시)과 겹치지 않는 시간으로 뒀다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GroupBuyPartnerSyncScheduler {

    private static final int LOOKBACK_DAYS = 90;

    private final GroupBuyOrderSyncService groupBuyOrderSyncService;

    @Scheduled(cron = "0 20 4 * * *", zone = "Asia/Seoul")
    public void runDailySync() {
        try {
            Map<String, Object> result = groupBuyOrderSyncService.syncAll(LOOKBACK_DAYS);
            log.info("[Scheduler] 공구 파트너 자동 집계 결과: {}", result);
        } catch (Exception e) {
            log.error("[Scheduler] 공구 파트너 자동 집계 실패", e);
        }
    }
}
