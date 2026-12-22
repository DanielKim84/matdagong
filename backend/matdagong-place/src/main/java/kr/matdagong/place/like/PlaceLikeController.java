package kr.matdagong.place.like;

import static kr.matdagong.place.like.PlaceLikeModels.*;

import jakarta.validation.Valid;
import kr.matdagong.common.security.AuthenticatedAccount;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 하트(가볼 곳)·별로였던 곳을 바꾸는 API입니다. 목록과 표시용 ID 묶음은 내 장소 API(MyPlaceController)가 보냅니다. */
@RestController
@RequestMapping("/api/v1/places")
public class PlaceLikeController {
    private final PlaceLikeService likes;

    public PlaceLikeController(PlaceLikeService likes) {
        this.likes = likes;
    }

    @PutMapping("/{placeId}/like")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setLike(
            @AuthenticationPrincipal Jwt jwt, @PathVariable String placeId, @Valid @RequestBody LikeRequest request) {
        likes.setLiked(AuthenticatedAccount.id(jwt), placeId, request.liked());
    }

    @PutMapping("/{placeId}/dislike")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setDislike(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable String placeId,
            @Valid @RequestBody DislikeRequest request) {
        likes.setDisliked(AuthenticatedAccount.id(jwt), placeId, request.disliked(), request.deviceLocation());
    }
}
