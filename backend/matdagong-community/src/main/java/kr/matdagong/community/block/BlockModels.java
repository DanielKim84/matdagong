package kr.matdagong.community.block;

import java.time.Instant;

/** 맛객 차단 API의 응답 자료형입니다. */
public final class BlockModels {
    private BlockModels() {}

    /**
     * 설정 "차단한 맛객" 목록의 한 줄입니다. 내가 직접 차단한 맛객이라 신고로 가려진 맛객도 닉네임·사진을 그대로 보여 줍니다(누구를
     * 풀지 알 수 있게).
     *
     * @param avatar 프로필 사진 주소. 없으면 null이고 화면이 기본 캐릭터(avatarVariant)를 그립니다.
     * @param blockedAt 차단한 시각. 목록 순서(최근 것부터)이자 다음 묶음 위치입니다.
     */
    public record BlockedTasterView(
            String tasterId, String tasterName, String avatar, int avatarVariant, Instant blockedAt) {}
}
