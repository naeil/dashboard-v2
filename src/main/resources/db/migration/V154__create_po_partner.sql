-- V154: 발주처 명단
-- 12/16 대표 지시: 발주처를 대시보드에서 등록한다.
--
-- 지금까지는 회사 PC 의 outreach/tracker.csv 한 파일에 영업 명단 1,500줄과 섞여 있었다.
-- 거기서 발주처 9줄을 찾아 고치는 것은 사실상 불가능했다. 명단을 여기로 옮긴다.
-- 회사 PC 의 메일 수신기는 이 표를 받아가 쓰고, 받아간 내용을 파일로 남겨 둔다.
-- 인터넷이 끊겨도 마지막으로 받아간 명단으로 계속 돈다.

CREATE TABLE IF NOT EXISTS po_partner (
    id         BIGSERIAL PRIMARY KEY,
    company_id BIGINT       NOT NULL DEFAULT 1,
    brand      VARCHAR(100) NOT NULL,              -- 거래처 이름 (화면·메일 카드에 보인다)
    email      VARCHAR(255) NOT NULL,              -- 발주 메일을 보내는 주소
    note       VARCHAR(500),                       -- 메모
    active     BOOLEAN      NOT NULL DEFAULT TRUE, -- 끄면 명단에서 빠진다. 지우지 않고 끌 수 있다
    created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (company_id, email)
);

COMMENT ON TABLE  po_partner IS '발주처 명단. 메일로 발주서를 보내오는 거래처.';
COMMENT ON COLUMN po_partner.email IS '소문자로 저장한다. 메일 수신기가 보낸사람 주소와 맞춰본다.';
COMMENT ON COLUMN po_partner.active IS 'FALSE 면 명단에서 빠진다. 거래가 끊긴 곳을 지우지 않고 보관할 때 쓴다.';

-- 12/16 기준 실제로 발주를 넣고 있는 곳. 수신 메일에서 확인한 주소다.
INSERT INTO po_partner (company_id, brand, email, note) VALUES
    (1, '제로스토어',   'order@zerostore.kr',       '거의 매일 발주. 10/12~12/16 41건'),
    (1, '제로스토어',   'zerosunny@zerostore.kr',   '같은 회사 두 번째 담당자'),
    (1, '제로연구소',   'yfsun_zerolab@naver.com',  '주 1~2회 발주. 10/12~12/16 14건'),
    (1, 'SL LIFE',   'ars@sllife.co.kr',         '올리브영 발주서. 올리브영 벤더라 AI 선제 연락 금지'),
    (1, 'SL LIFE',   'sjh@sllife.co.kr',         '올리브영 발주서'),
    (1, 'SL LIFE',   'yjs@sllife.co.kr',         '올리브영 발주서'),
    (1, '혁신기획',    'hsplanning11@naver.com',   '발주서·당근효소 주문서'),
    (1, '뉴트리플래닛',  'mjsim@nutriplanet.co.kr',  '프리당 생생효소 재발주')
ON CONFLICT (company_id, email) DO NOTHING;
