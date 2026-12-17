package naeil.dashboard.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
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
 * 회의록. 대표 회의 / 통화 / 지시 내용을 그대로 남기고,
 * 거기서 떨어지는 일정은 ScheduleEntry 로 연결한다.
 * source: MANUAL(직접 입력) / AGENT(에이전트 기록) / CEO(대표 발언)
 * 추가 전용 엔티티이며 기존 테이블에 영향 없음.
 */
@Entity
@Table(
        name = "meeting_note",
        indexes = {
                @Index(name = "idx_meeting_note_company_date", columnList = "company_id, meeting_date")
        })
@Getter
@Setter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
@Builder
public class MeetingNote {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "company_id", nullable = false)
    private Long companyId;

    @Column(name = "meeting_date", nullable = false)
    private LocalDate meetingDate;

    @Column(name = "start_time")
    private LocalTime startTime;

    @Column(name = "title", nullable = false, length = 300)
    private String title;

    @Column(name = "attendees", length = 500)
    private String attendees;

    @Column(name = "summary", columnDefinition = "TEXT")
    private String summary;

    @Column(name = "content", columnDefinition = "TEXT")
    private String content;

    @Column(name = "decisions", columnDefinition = "TEXT")
    private String decisions;

    @Column(name = "source", nullable = false, length = 20)
    @Builder.Default
    private String source = "MANUAL";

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
}
