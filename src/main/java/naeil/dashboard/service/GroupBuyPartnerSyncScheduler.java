package naeil.dashboard.service;

import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * 공구 파트너 판매 실적 자동 집계 스케줄러.
 *
 * 5시간마다 최근 90일 주문을 다시 훑는다. (한국시간 00:20, 05:20, 10:20, 15:20, 20:20)
 *
 * 기간을 90일로 넓게 잡는 이유: 최근 주문만 보면 나중에 취소·반품으로 상태가 바뀐
 * 지난 주문을 놓쳐 적립금이 실제보다 많게 남는다. 매번 전체를 다시 계산해 맞춘다.
 *
 * 20분에 도는 이유: 플레이오토 주문 수집(매 정시)과 시간을 겹치지 않게 뒀다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GroupBuyPartnerSyncScheduler {

    private static final int LOOKBACK_DAYS = 90;

    private final GroupBuyOrderSyncService groupBuyOrderSyncService;

    @Scheduled(cron = "0 20 0,5,10,15,20 * * *", zone = "Asia/Seoul")
    public void runScheduledSync() {
        try {
            Map<String, Object> result = groupBuyOrderSyncService.syncAll(LOOKBACK_DAYS);
            log.info("[Scheduler] 공구 파트너 자동 집계 결과: {}", result);
        } catch (Exception e) {
            log.error("[Scheduler] 공구 파트너 자동 집계 실패", e);
        }
    }
}
