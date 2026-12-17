package kr.matdagong.place.kakao;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Duration;
import java.util.List;
import kr.matdagong.common.http.RestClients;
import kr.matdagong.common.text.Texts;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다공 관리자가 가게 제보로 주소를 고칠 때, 그 주소로 위치(위도·경도)와 도로명·지번 주소를 카카오 Local 주소 검색에서 찾습니다.
 * 관리자 화면에 지도를 붙이는 대신 주소로 위치를 옮기기로 했습니다(2026-12-17 사용자 결정). 외부 호출이라 DB 트랜잭션 전에 부릅니다.
 */
@Component
public class KakaoAddressLookup {
    private static final String KAKAO_LOCAL_API_URL = "https://dapi.kakao.com";

    private final RestClient client;
    private final String restApiKey;

    @Autowired
    public KakaoAddressLookup(
            @Value("${dagong.kakao.rest-api-key}") String restApiKey,
            @Value("${dagong.kakao.connect-timeout}") Duration connectTimeout,
            @Value("${dagong.kakao.read-timeout}") Duration readTimeout) {
        this(RestClients.create(KAKAO_LOCAL_API_URL, connectTimeout, readTimeout), restApiKey);
    }

    KakaoAddressLookup(RestClient client, String restApiKey) {
        this.client = client;
        this.restApiKey = restApiKey == null ? "" : restApiKey.trim();
    }

    /** 주소에 맞는 첫 결과입니다. 찾지 못하면 400, 카카오를 쓸 수 없으면 503입니다. */
    public FoundAddress find(String address) {
        if (restApiKey.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "카카오 주소 찾기를 쓸 수 없어 주소를 고칠 수 없어요.");
        }
        AddressSearchResponse response;
        try {
            response = client.get()
                    .uri(uri -> uri.path("/v2/local/search/address.json")
                            .queryParam("query", address)
                            .queryParam("size", 1)
                            .build())
                    .header(HttpHeaders.AUTHORIZATION, "KakaoAK " + restApiKey)
                    .retrieve()
                    .body(AddressSearchResponse.class);
        } catch (RestClientException exception) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "카카오 주소 찾기에 닿지 못했어요. 잠시 뒤 다시 해 주세요.");
        }
        List<AddressDocument> documents =
                response == null || response.documents() == null ? List.of() : response.documents();
        if (documents.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "이 주소로 위치를 찾지 못했어요. 주소를 다시 확인해 주세요.");
        }
        AddressDocument document = documents.getFirst();
        String road = document.roadAddress() == null
                ? null
                : Texts.blankToNull(document.roadAddress().addressName());
        String lot = document.lotAddress() == null
                ? null
                : Texts.blankToNull(document.lotAddress().addressName());
        return new FoundAddress(
                road != null ? road : (lot != null ? lot : document.addressName()),
                road,
                lot,
                Double.parseDouble(document.y()),
                Double.parseDouble(document.x()));
    }

    /** address는 대표 주소(도로명이 있으면 도로명, 없으면 지번, restaurant_places.address와 같은 규칙)입니다. */
    public record FoundAddress(
            String address, String roadAddress, String lotAddress, double latitude, double longitude) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record AddressSearchResponse(List<AddressDocument> documents) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record AddressDocument(
            @JsonProperty("address_name") String addressName,
            String x,
            String y,
            @JsonProperty("road_address") AddressName roadAddress,
            @JsonProperty("address") AddressName lotAddress) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record AddressName(@JsonProperty("address_name") String addressName) {}
}
