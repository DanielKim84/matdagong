package kr.matdagong.api;

import static kr.matdagong.community.policy.PolicyModels.*;

import java.util.Map;
import kr.matdagong.community.policy.PolicyDocuments;
import kr.matdagong.place.location.NearbyPlaceGuard;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 앱 이용약관·개인정보 처리방침입니다. 가입 전에도 읽으므로 공개 API입니다. 약관은 커뮤니티 DB에 있지만 장소 모듈 값(방문 확인 거리)도
 * 넣어야 해서 두 모듈 밖인 이곳에서 채웁니다(관리자 화면도 같은 값을 씀, AdminSettingController).
 */
@RestController
public class PolicyController {
    private final PolicyDocuments policies;

    public PolicyController(PolicyDocuments policies) {
        this.policies = policies;
    }

    @GetMapping("/api/v1/public/policies/{type}")
    public PolicyView policy(@PathVariable String type) {
        return policies.view(typeOf(type), moduleValues());
    }

    /** 약관 본문에 쓸 수 있는 다른 모듈 값입니다. 이름은 본문 {{…}} 자리와 같습니다. */
    public static Map<String, String> moduleValues() {
        return Map.of("방문 확인 거리", NearbyPlaceGuard.MAX_VISIT_DISTANCE_LABEL);
    }

    /** 주소의 문서 이름(terms·privacy)을 바꿉니다. 모르는 이름이면 404입니다. */
    public static PolicyType typeOf(String path) {
        PolicyType type = PolicyType.fromPath(path);
        if (type == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "없는 문서예요.");
        return type;
    }
}
