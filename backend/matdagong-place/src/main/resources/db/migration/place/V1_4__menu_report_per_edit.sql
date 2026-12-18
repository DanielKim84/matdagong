-- 메뉴·가격 제보 다시 받기와 장소 DB 정리(2026-12-18).

-- 1) 메뉴·가격 제보는 "맛객이 기록을 고치기 전까지 종류마다 한 번"입니다. 그동안은 (제보한 사람, 기록, 이유)가 같으면 맛객이
--    기록을 고친 뒤에도 늘 같은 제보로 보아 다시 알리지 못했습니다. 제보할 때의 기록 수정 시각을 남겨 고유 기준에 넣습니다.
ALTER TABLE place_reports ADD COLUMN record_edited_at TIMESTAMPTZ;

-- 이미 있는 전달 제보: 그 뒤 기록을 고치지 않았으면 지금 기록 수정 시각을, 고쳤거나 기록이 지워졌으면 제보 시각을 넣습니다
-- (고친 뒤의 새 제보가 같은 제보로 묶이지 않게).
UPDATE place_reports pr
SET record_edited_at = CASE
        WHEN r.record_id IS NOT NULL AND COALESCE(r.edited_at, r.reg_dt) <= pr.reg_dt THEN COALESCE(r.edited_at, r.reg_dt)
        ELSE pr.reg_dt
    END
FROM place_reports target
LEFT JOIN restaurant_records r ON r.record_id = target.record_id
WHERE target.report_id = pr.report_id AND pr.status = 'FORWARDED';

ALTER TABLE place_reports ADD CONSTRAINT ck_place_reports_record_edited
    CHECK ((status = 'FORWARDED') = (record_edited_at IS NOT NULL));

DROP INDEX uk_place_reports_forwarded;
CREATE UNIQUE INDEX uk_place_reports_forwarded
    ON place_reports (account_id, record_id, reason, record_edited_at) WHERE status = 'FORWARDED';

COMMENT ON COLUMN place_reports.record_edited_at IS
    '메뉴·가격 제보 때 그 기록을 마지막으로 고친 시각(COALESCE(edited_at, reg_dt)). 같은 사람·기록·이유라도 이 값이 다르면(맛객이 '
    '고친 뒤) 새 제보로 받아 다시 알린다(uk_place_reports_forwarded, PlaceReportService). 기본 정보 제보는 비어 있다.';
COMMENT ON INDEX uk_place_reports_forwarded IS
    '같은 사람이 같은 기록을 같은 이유로, 맛객이 기록을 고치기 전에 거듭 제보하면 한 건으로 본다.';
COMMENT ON COLUMN place_reports.memo IS
    '사용자가 덧붙인 설명. 기타(OTHER)일 때는 꼭 받는다. 기본 정보 제보는 관리자 "가게 제보"가 보여 주고, 메뉴·가격 제보의 설명은 '
    '맛객에게 보내지 않는다(누가 썼는지 모르는 글이 그대로 가지 않게). 메뉴·가격 제보 설명을 보여 주는 화면은 아직 없다.';

-- 2) 매장 이용 조건 이름은 고정 목록이 아니라 커뮤니티 태그 사전의 매장 이용(VISIT) 태그로 검사합니다(PlaceRecordContentWriter).
COMMENT ON TABLE restaurant_record_visit_conditions IS
    '직접 방문해 확인한 맛집의 매장 이용 조건. 이름은 커뮤니티 태그 사전의 매장 이용(VISIT) 태그와 같고, '
    '장소 서비스가 저장 전에 태그 사전(TasteTagDirectory)에 있는 매장 이용 태그인지 검사한다. 관리자가 태그 이름을 바꾸면 함께 바뀐다.';

-- 3) 피하고 싶은 조건으로 뺄 장소(AvoidedPlaces)와 관리자 태그 관리의 기록 수·이름 바꾸기(PlaceAdminLookups)는 조건 이름으로
--    찾습니다. 기본 키(record_id, condition_name)는 이름으로 찾을 때 쓰이지 않아 이름이 앞인 색인을 둡니다.
CREATE INDEX idx_restaurant_record_visit_conditions_name
    ON restaurant_record_visit_conditions (condition_name, record_id);
COMMENT ON INDEX idx_restaurant_record_visit_conditions_name IS
    '조건 이름으로 기록 찾기(피하고 싶은 조건으로 뺄 장소, 관리자 태그 관리의 기록 수·이름 바꾸기)용.';

-- 4) 장소 DB의 관리자 처리 기록은 남기기만 하고 대상으로 찾는 조회가 없어 색인을 지웁니다(처리 내역을 보여 주는 화면을 만들면
--    그때 조회에 맞춰 다시 둡니다). 커뮤니티 DB의 같은 색인은 사용자 관리 처리 내역이 써서 그대로 둡니다.
DROP INDEX idx_admin_action_logs_target;
