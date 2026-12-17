package naeil.dashboard.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/**
 * 일정 한 건. 대표가 말한 내용 / 회의에서 나온 내용을 근거(sourceQuote)와 함께 남긴다.
 * category: MEETING(회의) / VISIT(방문·출장) / CALL(통화) / DEADLINE(마감) / SHIPPING(발송·출고)
 *           / REPORT(보고) / ETC(기타)
 * status: PLANNED(예정) / DONE(완료) / HOLD(보류) / CANCELED(취소)
 * source: CEO(대표 지시) / MEETING(회의) / AGENT(에이전트) / MANUAL(직접 입력)
 * 추가 전용 엔티티이며 기존 테이블에 영향 없음.
 */
@Entity
@Table(
        name = "schedule_entry",
        indexes = {
                @Index(name = "idx_schedule_entry_company_date", columnList = "company_id, schedule_date, start_time"),
                @Index(name = "idx_schedule_entry_company_status", columnList = "company_id, status, schedule_date")
        })
@Getter
@Setter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
@Builder
public class ScheduleEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "company_id", nullable = false)
    private Long companyId;

    @Column(name = "schedule_date", nullable = false)
    private LocalDate scheduleDate;

    @Column(name = "start_time")
    private LocalTime startTime;

    @Column(name = "end_time")
    private LocalTime endTime;

    @Column(name = "title", nullable = false, length = 300)
    private String title;

    @Column(name = "detail", length = 2000)
    private String detail;

    @Column(name = "category", nullable = false, length = 30)
    @Builder.Default
    private String category = "ETC";

    @Column(name = "status", nullable = false, length = 20)
    @Builder.Default
    private String status = "PLANNED";

    @Column(name = "owner", length = 100)
    private String owner;

    @Column(name = "counterpart", length = 200)
    private String counterpart;

    @Column(name = "location", length = 200)
    private String location;

    @Column(name = "source", nullable = false, length = 20)
    @Builder.Default
    private String source = "MANUAL";

    /** 대표가 실제로 한 말 / 회의에서 나온 문장. 일정의 근거. */
    @Column(name = "source_quote", length = 1000)
    private String sourceQuote;

    @Column(name = "meeting_note_id")
    private Long meetingNoteId;

    @Column(name = "done_at")
    private LocalDateTime doneAt;

    /** ALL(전사 공개) / EXEC(대표·관리자만). 기본은 전사 공개. */
    @Column(name = "visibility", nullable = false, length = 10)
    @Builder.Default
    private String visibility = "ALL";

    @Column(name = "created_by", length = 100)
    private String createdBy;

    /** 화면에 보여 줄 작성자 이름. createdBy 는 로그인 아이디다. */
    @Column(name = "created_by_name", length = 100)
    private String createdByName;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    /** 기한이 지났는데 아직 안 끝난 일정. */
    @Transient
    public boolean isOverdue() {
        return "PLANNED".equals(status)
                && scheduleDate != null
                && scheduleDate.isBefore(LocalDate.now());
    }
}
