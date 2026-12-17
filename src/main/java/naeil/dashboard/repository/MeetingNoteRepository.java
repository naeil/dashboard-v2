package naeil.dashboard.repository;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import naeil.dashboard.entity.MeetingNote;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface MeetingNoteRepository extends JpaRepository<MeetingNote, Long> {

    @Query("select m from MeetingNote m where m.companyId = :companyId "
            + "and m.visibility in :vis order by m.meetingDate desc, m.id desc")
    List<MeetingNote> findVisible(@Param("companyId") Long companyId,
                                  @Param("vis") Collection<String> vis);

    @Query("select m from MeetingNote m where m.companyId = :companyId "
            + "and m.visibility in :vis and m.meetingDate between :from and :to "
            + "order by m.meetingDate desc, m.id desc")
    List<MeetingNote> findVisibleBetween(@Param("companyId") Long companyId,
                                         @Param("vis") Collection<String> vis,
                                         @Param("from") LocalDate from,
                                         @Param("to") LocalDate to);

    Optional<MeetingNote> findByIdAndCompanyId(Long id, Long companyId);
}
