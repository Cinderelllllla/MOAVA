/* 알림 변경 이벤트 — 알림함(Misc.jsx)에서 읽음·삭제가 일어나면 발생, 상단 배지(Shell.jsx)가 개수를 다시 불러온다 */
export const NOTIFICATIONS_CHANGED = 'moava:notifications-changed';

export const notifyNotificationsChanged = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));

/** 서버가 준 linkPage가 앱 내부 경로인지 확인 ('/'로 시작, '//'·'\' 없음) */
export const isInternalLink = link =>
  typeof link === 'string' && link.startsWith('/') && !link.startsWith('//') && !link.includes('\\');

/** 알림 목적지가 모임 절차라면 관련 상세 탭으로 보정한다. */
export const resolveNotificationLink = notification => {
  const link = notification?.linkPage;
  if (!isInternalLink(link)) return null;

  const type = notification?.type || notification?.notifType;
  const body = String(notification?.body || '');
  const title = String(notification?.title || '');
  const isAccountChangeRequest =
    type === 'CONSENT_REQ' && body.includes('계좌 변경 동의 요청');
  const isAccountChangeResult =
    type === 'CONSENT_RESULT' && `${title} ${body}`.includes('계좌 변경');
  const query = link.includes('?') ? link.slice(link.indexOf('?') + 1) : '';
  const params = new URLSearchParams(query);
  const groupId = params.get('groupId');
  const validGroupId = /^[1-9]\d*$/.test(groupId || '') && Number.isSafeInteger(Number(groupId));

  if ((isAccountChangeRequest || isAccountChangeResult) && validGroupId) {
    const section = isAccountChangeResult ? 'account-change' : 'account-consent';
    return `/operations?groupId=${groupId}&section=${section}`;
  }

  if (!link.startsWith('/procedures?') || !validGroupId || params.has('tab')) {
    return link;
  }

  const content = `${title} ${body}`;
  const tab = type === 'DISSOLVE_REJECTED' || content.includes('해산') ? 'dissolve'
    : content.includes('모임장 승계') ? 'leader'
      : type === 'WITHDRAW_REQUEST' || /탈퇴|정산/.test(content) ? 'withdraw'
        : type === 'ORDER_REQUEST' || content.includes('수령 순서') ? 'order'
          : null;

  if (!tab) return link;
  params.set('tab', tab);
  return `/procedures?${params.toString()}`;
};
