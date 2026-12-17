package naeil.dashboard.repository;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import naeil.dashboard.entity.ScheduleEntry;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

/**
 * vis 파라미터는 보는 사람에게 허용된 공개 범위다.
 * 대표·관리자는 ["ALL","EXEC"], 직원은 ["ALL"] 만 넘어온다.
 */
@Repository
public interface ScheduleEntryRepository extends JpaRepository<ScheduleEntry, Long> {

    @Query("select s from ScheduleEntry s where s.companyId = :companyId "
            + "and s.visibility in :vis and s.scheduleDate between :from and :to "
            + "order by s.scheduleDate asc, s.startTime asc nulls last, s.id asc")
    List<ScheduleEntry> findVisibleBetween(@Param("companyId") Long companyId,
                                           @Param("vis") Collection<String> vis,
                                           @Param("from") LocalDate from,
                                           @Param("to") LocalDate to);

    @Query("select s from ScheduleEntry s where s.companyId = :companyId "
            + "and s.visibility in :vis and s.status = 'PLANNED' and s.scheduleDate < :before "
            + "order by s.scheduleDate asc, s.id asc")
    List<ScheduleEntry> findVisibleOverdue(@Param("companyId") Long companyId,
                                            @Param("vis") Collection<String> vis,
                                            @Param("before") LocalDate before);

    @Query("select s from ScheduleEntry s where s.companyId = :companyId "
            + "and s.visibility in :vis and s.meetingNoteId = :meetingNoteId "
            + "order by s.scheduleDate asc, s.startTime asc nulls last, s.id asc")
    List<ScheduleEntry> findVisibleByMeetingNote(@Param("companyId") Long companyId,
                                                  @Param("vis") Collection<String> vis,
                                                  @Param("meetingNoteId") Long meetingNoteId);

    List<ScheduleEntry> findAllByCompanyIdAndMeetingNoteIdOrderByScheduleDateAscIdAsc(
            Long companyId, Long meetingNoteId);

    Optional<ScheduleEntry> findByIdAndCompanyId(Long id, Long companyId);

    @Query("select count(s) from ScheduleEntry s where s.companyId = :companyId "
            + "and s.visibility in :vis and s.status = :status and s.scheduleDate = :date")
    long countVisibleByStatusOn(@Param("companyId") Long companyId,
                                @Param("vis") Collection<String> vis,
                                @Param("status") String status,
                                @Param("date") LocalDate date);

    @Query("select count(s) from ScheduleEntry s where s.companyId = :companyId "
            + "and s.visibility in :vis and s.status = 'PLANNED' and s.scheduleDate < :today")
    long countVisibleOverdue(@Param("companyId") Long companyId,
                             @Param("vis") Collection<String> vis,
                             @Param("today") LocalDate today);

    @Query("select count(s) from ScheduleEntry s where s.companyId = :companyId "
            + "and s.visibility in :vis and s.status = 'PLANNED' and s.scheduleDate between :from and :to")
    long countVisiblePlannedBetween(@Param("companyId") Long companyId,
                                    @Param("vis") Collection<String> vis,
                                    @Param("from") LocalDate from,
                                    @Param("to") LocalDate to);

    @Query("select s from ScheduleEntry s where s.companyId = :companyId "
            + "and s.scheduleDate = :date order by s.id asc")
    List<ScheduleEntry> findAllOn(@Param("companyId") Long companyId, @Param("date") LocalDate date);
}
