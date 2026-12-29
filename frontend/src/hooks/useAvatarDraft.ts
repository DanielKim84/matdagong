import { useEffect, useState } from "react";
import { IMAGE_TYPE_LABEL, isAllowedOriginalSize } from "../services/photos";
import { MAX_IMAGE_SIZE_LABEL, isAllowedImageType } from "../utils/profileImages";

/** 저장 전 프로필 사진 변경(새 파일·기본 캐릭터로 되돌림)과 미리보기 주소를 들고 있습니다. 가입 1단계와 프로필 편집이 함께 씁니다. */
export function useAvatarDraft(onError: (message: string) => void) {
  const [file, setFile] = useState<File>();
  const [isRemoved, setIsRemoved] = useState(false);
  const [preview, setPreview] = useState<string>();

  useEffect(() => {
    if (!file) {
      setPreview(undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function choose(next: File | undefined) {
    if (!next) return;
    if (!isAllowedImageType(next)) {
      onError(`${IMAGE_TYPE_LABEL} 이미지 파일을 선택해 주세요.`);
      return;
    }
    if (!isAllowedOriginalSize(next)) {
      onError(`이미지는 ${MAX_IMAGE_SIZE_LABEL} 이하로 선택해 주세요.`);
      return;
    }
    setFile(next);
    setIsRemoved(false);
  }

  function remove() {
    setFile(undefined);
    setIsRemoved(true);
  }

  function reset() {
    setFile(undefined);
    setIsRemoved(false);
  }

  return { file, isRemoved, preview, choose, remove, reset };
}
