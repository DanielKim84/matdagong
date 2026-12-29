package kr.matdagong.common.setting;

/**
 * 관리자 "운영 설정"에서 고치는 값의 목록입니다. 값은 커뮤니티 DB operation_settings에 이 이름을 열쇠로 둡니다. 이름표·설명·범위도 여기
 * 한 곳에 두고 관리자 화면은 서버가 내려준 것을 그대로 그립니다(화면에 따로 적지 않음). policyLabel이 있는 설정은 약관 본문의
 * {{이름}} 자리에 들어갑니다(커뮤니티 PolicyDocuments).
 */
public enum OperationSetting {
    REPORT_REVIEW_REPORTERS(Group.REPORT, "관리자 확인", "서로 다른 사람이 이만큼 신고하면 '맛객 신고' 목록에 올라와요.", "명", 1, 100, "신고 확인 인원"),
    REPORT_HIDE_REPORTERS(Group.REPORT, "자동 가림", "서로 다른 사람이 이만큼 신고하면 관리자가 보기 전이라도 프로필을 가려요.", "명", 1, 100, "자동 가림 인원"),
    REPORT_ILLEGAL_PHOTO_REPORTERS(
            Group.REPORT,
            "불법·음란 사진 확인",
            "불법·음란한 사진 신고는 서로 다른 사람이 이만큼만 신고해도 '맛객 신고' 목록에 올라와요.",
            "명",
            1,
            100,
            "불법 사진 신고 확인 인원"),
    APPEAL_RETRY_DAYS(Group.REPORT, "이의 다시 신청", "이의 신청을 받아들이지 않으면 이만큼 지난 뒤 다시 신청할 수 있어요.", "일", 0, 365, "이의 재신청 기간"),
    AVOID_MIN_TASTERS(Group.AVOID, "모인 맛객", "한 가게에 공개 기록을 남긴 맛객이 이만큼 이상일 때부터 따져요.", "명", 1, 100, null),
    AVOID_SHARE_DENOMINATOR(Group.AVOID, "비율 (분모)", "그중 몇 분의 몇 이상이 같은 조건을 골랐을 때 빼는지의 '분의' 앞 숫자예요.", "", 1, 100, null),
    AVOID_SHARE_NUMERATOR(Group.AVOID, "비율 (분자)", "그중 몇 분의 몇 이상이 같은 조건을 골랐을 때 빼는지의 '분의' 뒤 숫자예요.", "", 1, 100, null),
    TRUST_EXPERIENCE_WEIGHT(
            Group.TRUST,
            "경험 일치 비중",
            "함께 다녀온 곳 가운데 둘 다 좋았던 곳의 비율이 신뢰 %에 들어가는 비중이에요. 세 비중의 합으로 나눠 신뢰 %를 내요.",
            "",
            1,
            100,
            null),
    TRUST_TAG_WEIGHT(Group.TRUST, "같은 맛집 태그 비중", "둘 다 기록한 맛집에서 고른 태그·매장 정보가 겹친 정도의 비중이에요.", "", 0, 100, null),
    TRUST_TASTE_WEIGHT(Group.TRUST, "취향 일치 비중", "프로필 취향 태그가 겹친 정도(취향 %)의 비중이에요.", "", 0, 100, null),
    TRUST_MIN_SHARED_PLACES(
            Group.TRUST, "함께 다녀온 곳", "함께 다녀온 곳(둘 다 좋았던 곳 + 엇갈린 곳)이 이만큼 쌓여야 신뢰 %를 보여 주고 등급을 매겨요.", "곳", 1, 100, null),
    TRUST_TRUSTED_PERCENT(
            Group.TRUST, "믿고 가는 맛객", "신뢰가 이만큼 이상이면 믿고 가는 맛객으로 지도 핀에 별을 달고 추천순 맨 앞에 둬요.", "%", 1, 100, null),
    TRUST_DIFFERENT_PERCENT(Group.TRUST, "입맛 다름", "신뢰가 이만큼 미만이면 입맛이 다른 편으로 알리고 추천순 맨 뒤에 둬요.", "%", 0, 99, null),
    TASTER_CAFE_PERCENT(
            Group.TASTER,
            "카페·디저트 맛객",
            "공개 기록 가운데 카페·디저트 가게가 이 비율을 넘으면 카페·디저트 맛객, 식당이 이 비율을 넘으면 식당 맛객으로 봐요. 어느 쪽도 넘지 않으면 둘 다예요.",
            "%",
            50,
            99,
            null),
    NOTIFICATION_KEEP_DAYS(
            Group.NOTIFICATION, "알림 보관", "알림은 이만큼 지나면 알림함에서 지워져요. 새로 만드는 알림부터 적용돼요.", "일", 1, 365, "알림 보관 일수"),
    RECENT_PLACE_KEEP_DAYS(Group.KEEP, "최근 본 곳 보관", "최근 본 곳은 본 지 이만큼 지나면 목록에서 빠져요.", "일", 1, 365, null),
    RECENT_PLACE_MAX(Group.KEEP, "최근 본 곳 수", "최근 본 곳은 한 사람당 이만큼까지만 남겨요. 넘으면 오래전에 본 곳부터 빠져요.", "곳", 1, 200, null),
    ACTIVITY_KEEP_DAYS(
            Group.KEEP,
            "앱 사용 기록 보관",
            "맛객이 앱을 쓴 날 기록은 이만큼 지나면 매일 새벽에 지워요. 사용자 현황의 '오늘 쓴 사람'을 세는 기록이에요.",
            "일",
            2,
            365,
            null),
    STATS_ACTIVE_NOW_MINUTES(Group.STATS, "지금 쓰는 사람", "사용자 현황에서 최근 이만큼 안에 앱을 쓴 사람을 '지금 쓰는 사람'으로 세요.", "분", 2, 60, null),
    STATS_SIGNUP_DAYS(Group.STATS, "새 가입 그래프", "사용자 현황의 새 가입 막대그래프에 오늘까지 이만큼의 날을 보여 줘요.", "일", 7, 90, null),
    OPERATOR_NAME(Group.OPERATOR, "운영자 상호", "약관과 앱 설정의 사업자 정보에 보이는 운영자 이름이에요.", null, 0, 60, "운영자"),
    CONTACT_EMAIL(Group.OPERATOR, "문의 이메일", "약관·개인정보 처리방침과 앱 설정의 문의하기가 쓰는 문의처예요.", null, 0, 100, "문의 이메일"),
    PRIVACY_OFFICER(
            Group.OPERATOR, "개인정보 보호책임자", "이름과 직책을 적어요(예: 홍길동 대표). 앱 설정의 사업자 정보에도 보여요.", null, 0, 60, "개인정보 보호책임자");

    /** 관리자 화면에서 묶어 보이는 칸입니다. */
    public enum Group {
        REPORT,
        AVOID,
        TRUST,
        TASTER,
        NOTIFICATION,
        KEEP,
        STATS,
        OPERATOR
    }

    private final Group group;
    private final String label;
    private final String description;
    private final String unit;
    private final int min;
    private final int max;
    private final String policyLabel;

    /**
     * @param unit 숫자 설정의 단위(명·일·곳·분·%, 없으면 빈 글자)입니다. null이면 글자 설정이고 min·max는 글자 수입니다.
     * @param policyLabel 약관 본문에서 {{이 이름}}으로 쓰는 자리 이름입니다. 약관에 안 쓰면 null입니다.
     */
    OperationSetting(Group group, String label, String description, String unit, int min, int max, String policyLabel) {
        this.group = group;
        this.label = label;
        this.description = description;
        this.unit = unit;
        this.min = min;
        this.max = max;
        this.policyLabel = policyLabel;
    }

    public Group group() {
        return group;
    }

    public String label() {
        return label;
    }

    public String description() {
        return description;
    }

    public String unit() {
        return unit;
    }

    public boolean isNumber() {
        return unit != null;
    }

    public int min() {
        return min;
    }

    public int max() {
        return max;
    }

    public String policyLabel() {
        return policyLabel;
    }
}
