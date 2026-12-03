-- 07. 곗돈 지급 이체 기록 (PAYOUT_TRANSFER)
-- 모임장이 [곗돈 지급]으로 모임 계좌 → 수령자 모의 계좌에 실제 이체한 내역.
-- 한 회원에게 한 번만 지급 (UK_PAYOUT_TRANSFER_1), 같은 거래번호 중복 불가 (UK_PAYOUT_TRANSFER_2).
-- 이미 있으면 건너뛰므로 여러 번 실행해도 안전합니다.
DECLARE
    v_cnt NUMBER;
BEGIN
    SELECT COUNT(*) INTO v_cnt FROM USER_TABLES WHERE TABLE_NAME = 'PAYOUT_TRANSFER';
    IF v_cnt = 0 THEN
        EXECUTE IMMEDIATE q'[
            CREATE TABLE PAYOUT_TRANSFER (
                PAYOUT_TRANSFER_ID  NUMBER(10)    NOT NULL,
                GROUP_ID            NUMBER(10)    NOT NULL,
                MEMBER_ID           NUMBER(10)    NOT NULL,
                BANK_TRAN_ID        VARCHAR2(20)  NOT NULL,
                AMOUNT              NUMBER(15)    NOT NULL,
                FROM_FIN_NUM        VARCHAR2(24)  NOT NULL,
                TO_FIN_NUM          VARCHAR2(24)  NOT NULL,
                CREATED_BY          NUMBER(10)    NOT NULL,
                CREATED_AT          DATE          DEFAULT SYSDATE NOT NULL,
                CONSTRAINT PK_PAYOUT_TRANSFER PRIMARY KEY (PAYOUT_TRANSFER_ID),
                CONSTRAINT UK_PAYOUT_TRANSFER_1 UNIQUE (GROUP_ID, MEMBER_ID),
                CONSTRAINT UK_PAYOUT_TRANSFER_2 UNIQUE (BANK_TRAN_ID),
                CONSTRAINT CK_PAYOUT_TRANSFER_1 CHECK (AMOUNT > 0)
            )]';
    END IF;

    SELECT COUNT(*) INTO v_cnt FROM USER_SEQUENCES WHERE SEQUENCE_NAME = 'SEQ_PAYOUT_TRANSFER';
    IF v_cnt = 0 THEN
        EXECUTE IMMEDIATE 'CREATE SEQUENCE SEQ_PAYOUT_TRANSFER START WITH 1 INCREMENT BY 1 NOCACHE';
    END IF;
END;
/
