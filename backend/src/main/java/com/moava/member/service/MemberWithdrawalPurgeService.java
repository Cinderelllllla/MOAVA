package com.moava.member.service;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.moava.member.mapper.MemberMapper;
import com.moava.member.mapper.SocialAccountMapper;

@Service
public class MemberWithdrawalPurgeService {

    private final MemberMapper memberMapper;
    private final SocialAccountMapper socialAccountMapper;

    @Autowired
    public MemberWithdrawalPurgeService(MemberMapper memberMapper, SocialAccountMapper socialAccountMapper) {
        this.memberMapper = memberMapper;
        this.socialAccountMapper = socialAccountMapper;
    }

    @Transactional
    public boolean purgeOne(Long memberId) {
        int result = memberMapper.deleteWithdrawnMember(memberId);
        if (result == 1) {
            memberMapper.rejectPendingJoinRequests(memberId);
            if (socialAccountMapper != null) {
                socialAccountMapper.deleteAllSocialAccounts(memberId);
            }
            return true;
        }
        return false;
    }
}
