package kr.matdagong.place.kakao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.queryParam;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import kr.matdagong.place.kakao.KakaoAddressLookup.FoundAddress;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

/** 관리자가 가게 제보로 주소를 고칠 때 카카오 Local 주소 검색에서 위치와 도로명·지번 주소를 찾는 규칙을 검증합니다. */
class KakaoAddressLookupTest {
    private static final String ADDRESS_URL = "https://dapi.kakao.com/v2/local/search/address.json";

    private MockRestServiceServer server;
    private KakaoAddressLookup lookup;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://dapi.kakao.com");
        server = MockRestServiceServer.bindTo(builder).build();
        lookup = new KakaoAddressLookup(builder.build(), " rest-key ");
    }

    @Test
    void 주소를_찾으면_첫_결과의_도로명_주소를_대표_주소로_하고_위도_경도를_준다() {
        server.expect(requestTo(startsWith(ADDRESS_URL)))
                .andExpect(header("Authorization", "KakaoAK rest-key"))
                .andExpect(queryParam("size", "1"))
                .andRespond(withSuccess(
                        """
                        {"documents": [
                          {"address_name": "서울 마포구 연남동 1-1", "x": "126.9230", "y": "37.5660",
                           "road_address": {"address_name": "서울 마포구 연남로 1"},
                           "address": {"address_name": "서울 마포구 연남동 1-1"}},
                          {"address_name": "다른 주소", "x": "127.0", "y": "37.0"}
                        ], "meta": {"total_count": 2}}
                        """,
                        MediaType.APPLICATION_JSON));

        FoundAddress found = lookup.find("서울 마포구 연남로 1");

        assertThat(found)
                .isEqualTo(new FoundAddress("서울 마포구 연남로 1", "서울 마포구 연남로 1", "서울 마포구 연남동 1-1", 37.5660, 126.9230));
        server.verify();
    }

    @Test
    void 도로명_주소가_없으면_지번_주소를_둘_다_없으면_찾은_주소_글자를_대표_주소로_한다() {
        server.expect(requestTo(startsWith(ADDRESS_URL)))
                .andRespond(withSuccess(
                        """
                        {"documents": [{"address_name": "제주 서귀포시 성산읍 1", "x": "126.9", "y": "33.4",
                          "road_address": null, "address": {"address_name": "제주 서귀포시 성산읍 고성리 1"}}]}
                        """,
                        MediaType.APPLICATION_JSON));
        server.expect(requestTo(startsWith(ADDRESS_URL)))
                .andRespond(withSuccess(
                        """
                        {"documents": [{"address_name": "제주 서귀포시 성산읍", "x": "126.9", "y": "33.4",
                          "road_address": {"address_name": " "}}]}
                        """,
                        MediaType.APPLICATION_JSON));

        assertThat(lookup.find("성산읍 1"))
                .isEqualTo(new FoundAddress("제주 서귀포시 성산읍 고성리 1", null, "제주 서귀포시 성산읍 고성리 1", 33.4, 126.9));
        assertThat(lookup.find("성산읍")).isEqualTo(new FoundAddress("제주 서귀포시 성산읍", null, null, 33.4, 126.9));
    }

    @Test
    void 찾은_주소가_없으면_주소를_다시_확인하라고_막는다() {
        server.expect(requestTo(startsWith(ADDRESS_URL)))
                .andRespond(withSuccess("{\"documents\": []}", MediaType.APPLICATION_JSON));
        server.expect(requestTo(startsWith(ADDRESS_URL))).andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));

        assertStatus(() -> lookup.find("없는 주소"), HttpStatus.BAD_REQUEST);
        assertStatus(() -> lookup.find("없는 주소"), HttpStatus.BAD_REQUEST);
    }

    @Test
    void 카카오_호출이_실패하거나_키가_없으면_주소를_고칠_수_없다고_알린다() {
        server.expect(requestTo(startsWith(ADDRESS_URL))).andRespond(withServerError());

        assertStatus(() -> lookup.find("서울 마포구 연남로 1"), HttpStatus.SERVICE_UNAVAILABLE);
        // 키가 없으면 카카오를 부르지 않습니다(기다리는 요청이 없는 가짜 서버라 부르면 단언 오류로 실패).
        RestClient.Builder unused = RestClient.builder().baseUrl("https://dapi.kakao.com");
        MockRestServiceServer.bindTo(unused).build();
        assertStatus(
                () -> new KakaoAddressLookup(unused.build(), null).find("서울 마포구 연남로 1"),
                HttpStatus.SERVICE_UNAVAILABLE);
    }

    private static void assertStatus(ThrowingCallable call, HttpStatus status) {
        assertThatThrownBy(call).isInstanceOfSatisfying(ResponseStatusException.class, exception -> assertThat(
                        exception.getStatusCode())
                .isEqualTo(status));
    }
}
