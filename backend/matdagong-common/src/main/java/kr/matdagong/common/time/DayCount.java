package kr.matdagong.common.time;

import java.time.LocalDate;

/**
 * 하루(요청한 시간대의 날짜, "2026-12-18")에 든 항목 수입니다. 서버가 목록을 나눠 줘도 화면 날짜 띠의 "N개"·"N곳"을 받은 만큼이
 * 아니라 전체 수로 보여 주려고 목록과 함께 보냅니다(알림함 NotificationService.list, 내 장소 목록 MyPlaceService). 화면은
 * utils/dateGroups의 countByDayGroups·countByPeriodGroups로 띠마다 더합니다.
 */
public record DayCount(LocalDate day, int count) {}
