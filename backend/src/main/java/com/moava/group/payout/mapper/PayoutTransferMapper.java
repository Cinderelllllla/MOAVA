package com.moava.group.payout.mapper;

import com.moava.group.payout.dto.PayoutTransferDto;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/**
 * 곗돈 지급 이체(PAYOUT_TRANSFER) · 모임 계좌 거래내역 조회 전용 매퍼.
 * 기존 이체 엔진·수령 완료 매퍼는 건드리지 않고, 필요한 조회만 새로 둔다.
 */
@Mapper
public interface PayoutTransferMapper {

    /** 모임 기본 정보 + 현재(CURRENT) 모임 계좌 (인증 상태 무관, 없으면 계좌 칸이 null) */
    @Select("""
            SELECT g.GROUP_ID                   AS groupId,
                   g.TITLE                      AS title,
                   g.OWNER_ID                   AS ownerId,
                   g.STATUS                     AS status,
                   g.AMOUNT                     AS amount,
                   ga.BANK_NAME                 AS accountBankName,
                   TRIM(ga.ACCOUNT_NO_LAST4)    AS accountLast4,
                   TRIM(ga.ACCOUNT_NO_HASH)     AS accountNoHash,
                   ga.VERIFY_STATUS             AS accountVerifyStatus
              FROM GYE_GROUP g
              LEFT JOIN GYE_ACCOUNT ga
                ON ga.GROUP_ID = g.GROUP_ID
               AND ga.ACCOUNT_STATUS = 'CURRENT'
             WHERE g.GROUP_ID = #{groupId}
             FETCH FIRST 1 ROWS ONLY
            """)
    PayoutTransferDto.GroupRow selectGroup(@Param("groupId") long groupId);

    /** 이 모임의 ACTIVE 회원인지 */
    @Select("""
            SELECT COUNT(*) FROM GYE_MEMBER
             WHERE GROUP_ID = #{groupId} AND MEMBER_ID = #{memberId} AND STATUS = 'ACTIVE'
            """)
    int countActiveMember(@Param("groupId") long groupId, @Param("memberId") long memberId);

    /** 현재 ACTIVE 회원 수 (모임장 포함) — 지급액 = 월 납입액 × 이 값 */
    @Select("SELECT COUNT(*) FROM GYE_MEMBER WHERE GROUP_ID = #{groupId} AND STATUS = 'ACTIVE'")
    int countActiveMembers(@Param("groupId") long groupId);

    /** 이 모임에 한 번이라도 참여한 회원 (탈퇴·강퇴 포함) — 거래 상대 계좌를 회원으로 표시할 때 사용 */
    @Select("""
            SELECT gm.MEMBER_ID AS memberId, m.NAME AS memberName, gm.STATUS AS memberStatus
              FROM GYE_MEMBER gm
              JOIN MEMBER m ON m.MEMBER_ID = gm.MEMBER_ID
             WHERE gm.GROUP_ID = #{groupId}
            """)
    List<PayoutTransferDto.GroupMemberRow> selectGroupMembers(@Param("groupId") long groupId);

    /**
     * 모임 계좌(모의 원장) 거래내역 중 "모임 관련" 건만 한 페이지.
     * - 회비: 입금 + 보낸 계좌 주인이 이 모임 회원(USER_SEQ_NO = '1' + 회원번호 9자리) → 회원별 입금 순번 = 회비 회차
     * - 곗돈 지급: 출금 + PAYOUT_TRANSFER 에 같은 거래번호
     * 그 외(충전, 모임 외 입출금)는 제외.
     */
    @Select("""
            SELECT txId, inoutType, tranAmt, afterBalanceAmt, printContent, counterpartyName,
                   counterpartyUserSeqNo, tranAt, duesRound, payoutMemberId
              FROM (
                    SELECT t.TX_ID              AS txId,
                           t.INOUT_TYPE         AS inoutType,
                           t.TRAN_AMT           AS tranAmt,
                           t.AFTER_BALANCE_AMT  AS afterBalanceAmt,
                           t.PRINT_CONTENT      AS printContent,
                           t.COUNTERPARTY_NAME  AS counterpartyName,
                           c.USER_SEQ_NO        AS counterpartyUserSeqNo,
                           TO_CHAR(t.TRAN_AT, 'YYYY-MM-DD HH24:MI') AS tranAt,
                           t.TRAN_AT            AS sortAt,
                           CASE WHEN t.INOUT_TYPE = '입금' AND gm.MEMBER_ID IS NOT NULL
                                THEN ROW_NUMBER() OVER (
                                       PARTITION BY CASE WHEN t.INOUT_TYPE = '입금' AND gm.MEMBER_ID IS NOT NULL
                                                         THEN c.USER_SEQ_NO END
                                       ORDER BY t.TRAN_AT, t.TX_ID)
                           END                  AS duesRound,
                           pt.MEMBER_ID         AS payoutMemberId
                      FROM MOCK_KFTC_TRANSACTION t
                      LEFT JOIN MOCK_KFTC_ACCOUNT c ON c.FINTECH_USE_NUM = t.COUNTERPARTY_FIN_NUM
                      LEFT JOIN GYE_MEMBER gm
                        ON gm.GROUP_ID = #{groupId}
                       AND c.USER_SEQ_NO = '1' || LPAD(gm.MEMBER_ID, 9, '0')
                      LEFT JOIN PAYOUT_TRANSFER pt
                        ON pt.BANK_TRAN_ID = t.BANK_TRAN_ID
                       AND pt.GROUP_ID = #{groupId}
                     WHERE t.FINTECH_USE_NUM = #{fintechUseNum}
                   ) x
             WHERE (x.inoutType = '입금' AND x.duesRound IS NOT NULL)
                OR (x.inoutType = '출금' AND x.payoutMemberId IS NOT NULL)
             ORDER BY x.sortAt DESC, x.txId DESC
             OFFSET #{offset} ROWS FETCH NEXT #{size} ROWS ONLY
            """)
    List<PayoutTransferDto.LedgerRow> selectLedger(@Param("groupId") long groupId,
                                                   @Param("fintechUseNum") String fintechUseNum,
                                                   @Param("offset") int offset,
                                                   @Param("size") int size);

    /** selectLedger 와 같은 조건의 건수 */
    @Select("""
            SELECT COUNT(*)
              FROM MOCK_KFTC_TRANSACTION t
              LEFT JOIN MOCK_KFTC_ACCOUNT c ON c.FINTECH_USE_NUM = t.COUNTERPARTY_FIN_NUM
             WHERE t.FINTECH_USE_NUM = #{fintechUseNum}
               AND (
                    (t.INOUT_TYPE = '입금' AND EXISTS (
                        SELECT 1 FROM GYE_MEMBER gm
                         WHERE gm.GROUP_ID = #{groupId}
                           AND c.USER_SEQ_NO = '1' || LPAD(gm.MEMBER_ID, 9, '0')))
                 OR (t.INOUT_TYPE = '출금' AND EXISTS (
                        SELECT 1 FROM PAYOUT_TRANSFER pt
                         WHERE pt.BANK_TRAN_ID = t.BANK_TRAN_ID AND pt.GROUP_ID = #{groupId}))
               )
            """)
    int countLedger(@Param("groupId") long groupId, @Param("fintechUseNum") String fintechUseNum);

    /** 수령자가 이 모임 계좌로 가장 최근에 회비를 보낸 본인 계좌 (없으면 null) */
    @Select("""
            SELECT t.COUNTERPARTY_FIN_NUM
              FROM MOCK_KFTC_TRANSACTION t
              JOIN MOCK_KFTC_ACCOUNT c ON c.FINTECH_USE_NUM = t.COUNTERPARTY_FIN_NUM
             WHERE t.FINTECH_USE_NUM = #{groupFinNum}
               AND t.INOUT_TYPE = '입금'
               AND c.USER_SEQ_NO = #{userSeqNo}
               AND c.STATUS = 'ACTIVE'
             ORDER BY t.TRAN_AT DESC, t.TX_ID DESC
             FETCH FIRST 1 ROWS ONLY
            """)
    String selectLastPaidFromFinNum(@Param("groupFinNum") String groupFinNum,
                                    @Param("userSeqNo") String userSeqNo);

    /** 이미 지급 이체한 회원인지 */
    @Select("SELECT COUNT(*) FROM PAYOUT_TRANSFER WHERE GROUP_ID = #{groupId} AND MEMBER_ID = #{memberId}")
    int countPayoutTransfer(@Param("groupId") long groupId, @Param("memberId") long memberId);

    @Insert("""
            INSERT INTO PAYOUT_TRANSFER (
                PAYOUT_TRANSFER_ID, GROUP_ID, MEMBER_ID, BANK_TRAN_ID, AMOUNT,
                FROM_FIN_NUM, TO_FIN_NUM, CREATED_BY, CREATED_AT
            ) VALUES (
                SEQ_PAYOUT_TRANSFER.NEXTVAL, #{groupId}, #{memberId}, #{bankTranId}, #{amount},
                #{fromFinNum}, #{toFinNum}, #{createdBy}, SYSDATE
            )
            """)
    int insertPayoutTransfer(@Param("groupId") long groupId,
                             @Param("memberId") long memberId,
                             @Param("bankTranId") String bankTranId,
                             @Param("amount") long amount,
                             @Param("fromFinNum") String fromFinNum,
                             @Param("toFinNum") String toFinNum,
                             @Param("createdBy") long createdBy);
}
