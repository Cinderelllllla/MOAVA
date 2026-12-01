/* 알림 변경 이벤트 — 알림함(Misc.jsx)에서 읽음·삭제가 일어나면 발생, 상단 배지(Shell.jsx)가 개수를 다시 불러온다 */
export const NOTIFICATIONS_CHANGED = 'moava:notifications-changed';

export const notifyNotificationsChanged = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));

/** 서버가 준 linkPage가 앱 내부 경로인지 확인 ('/'로 시작, '//'·'\' 없음) */
export const isInternalLink = link =>
  typeof link === 'string' && link.startsWith('/') && !link.startsWith('//') && !link.includes('\\');

/** 기존 계좌 변경 동의 알림은 저장된 링크가 /procedures일 수 있어 목적지를 보정한다. */
export const resolveNotificationLink = notification => {
  const link = notification?.linkPage;
  if (!isInternalLink(link)) return null;

  const type = notification?.type || notification?.notifType;
  if (type !== 'CONSENT_REQ' || !String(notification?.body || '').includes('계좌 변경 동의 요청')) {
    return link;
  }

  const query = link.includes('?') ? link.slice(link.indexOf('?') + 1) : '';
  const groupId = new URLSearchParams(query).get('groupId');
  if (!/^[1-9]\d*$/.test(groupId || '') || !Number.isSafeInteger(Number(groupId))) {
    return link;
  }

  return `/operations?groupId=${groupId}&section=account-consent`;
};
