import { useRef, useState } from "react";
import type { PlacePager } from "../services/kakao";
import { LIST_PAGE_SIZE } from "./useListPage";

/** 가게 목록을 처음과 더 보기 때마다 앱 목록 공통 수(LIST_PAGE_SIZE)씩 보여 줍니다(카카오는 한 쪽 15곳씩 받아 둠). */
const PAGE_SIZE = LIST_PAGE_SIZE;

/**
 * 카카오 가게 넘김(services/kakao PlacePager)을 화면 상태로 들고 있는 훅입니다(기록하기 1단계·빠른 저장의 가게 목록, 내 지도 장소
 * 검색, 발견 검색 끝 "맛객 기록 없는 가게"). start로 새 목록을 열고(앞선 목록은 버림), 목록 끝에 닿으면 loadMore로 다음 묶음을 붙입니다.
 * 다음 묶음을 못 받으면 isMoreFailed로 알리고 더 보기는 남깁니다(components/ListMore가 "다시 불러오기"로 보여 줌).
 */
export function usePlacePager() {
  const [places, setPlaces] = useState<KakaoPlaceResult[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isMoreFailed, setIsMoreFailed] = useState(false);
  const pager = useRef<PlacePager | null>(null);
  // 늦게 도착한 이전 목록이 새 목록을 덮지 않도록 순번을 셉니다.
  const seq = useRef(0);
  const isLoadingMoreRef = useRef(false);

  /**
   * 새 목록을 열고 첫 묶음을 받아 돌려줍니다. 그 사이 다른 start·clear가 불렸으면 결과를 버리고 null입니다.
   * 받지 못하면 오류를 그대로 던집니다(지금 목록일 때만).
   */
  async function start(open: () => Promise<PlacePager>): Promise<KakaoPlaceResult[] | null> {
    const id = ++seq.current;
    pager.current = null;
    isLoadingMoreRef.current = false;
    setIsLoading(true);
    setIsLoadingMore(false);
    setIsMoreFailed(false);
    try {
      const next = await open();
      const first = await next.next(PAGE_SIZE);
      if (id !== seq.current) return null;
      pager.current = next;
      setPlaces(first);
      setHasMore(next.hasMore);
      return first;
    } catch (cause) {
      if (id !== seq.current) return null;
      throw cause;
    } finally {
      if (id === seq.current) setIsLoading(false);
    }
  }

  /** 다음 묶음을 목록 끝에 붙입니다. 받는 중이거나 더 없으면 무시하고, 못 받으면 더 보기를 남긴 채 실패를 알립니다(다시 누르면 다시 받음). */
  async function loadMore() {
    const current = pager.current;
    if (!current || !current.hasMore || isLoadingMoreRef.current) return;
    const id = seq.current;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    setIsMoreFailed(false);
    try {
      const more = await current.next(PAGE_SIZE);
      if (id !== seq.current) return;
      setPlaces((shown) => [...shown, ...more]);
      setHasMore(current.hasMore);
    } catch {
      if (id === seq.current) setIsMoreFailed(true);
    } finally {
      if (id === seq.current) {
        isLoadingMoreRef.current = false;
        setIsLoadingMore(false);
      }
    }
  }

  function clear() {
    seq.current += 1;
    pager.current = null;
    isLoadingMoreRef.current = false;
    setPlaces([]);
    setHasMore(false);
    setIsLoading(false);
    setIsLoadingMore(false);
    setIsMoreFailed(false);
  }

  return { places, hasMore, isLoading, isLoadingMore, isMoreFailed, start, loadMore, clear };
}
