/* 상단 알림 드롭다운 (MOA-105) — 종 아이콘을 누르면 최근 알림이 아래로 펼쳐진다.
   - 열 때마다 최근 알림을 서버에서 받아 온다 (안 읽은 알림은 파란 점·굵은 글씨)
   - 알림을 누르면 읽음 처리 후 관련 화면으로 이동 (알림함 화면과 같은 규칙: 앱 내부 링크만, ?groupId= 면 그 모임 선택)
   - '모두 읽기', '알림 전체 보기'(알림함 화면)
   글자는 JSX 로만 그린다(자동 이스케이프). */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../common/store';
import { fetchNotifications, markNotificationRead, markAllNotificationsRead } from '../api';
import { notifyNotificationsChanged, resolveNotificationLink } from '../common/notificationEvents';
import Icon from './Icon';

const LIMIT = 10;   // 알림 팝업에는 최근 10개까지 (MOA-105)

/** "2026-11-26T19:16:00" → 방금 전 / N분 전 / N시간 전 / 11.26 */
function ago(v) {
  const d = new Date(v);
  if (!v || Number.isNaN(d.getTime())) return '';
  const min = Math.floor((Date.now() - d.getTime()) / 60000);
  if (min < 1) return '방금 전';
  if (min < 60) return `${min}분 전`;
  if (min < 60 * 24) return `${Math.floor(min / 60)}시간 전`;
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() === new Date().getFullYear() ? `${p(d.getMonth() + 1)}.${p(d.getDate())}` : `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

export default function NotificationDropdown({ open, onToggle, unread, isAdmin }) {
  const { setUi } = useApp();
  const nav = useNavigate();
  const [state, setState] = useState({ status: 'idle', items: [], error: '' });
  const [busy, setBusy] = useState(false);
  const allPath = isAdmin ? '/admin/notifications' : '/notifications';

  const load = useCallback(() => {
    let alive = true;
    setState(s => ({ ...s, status: 'loading', error: '' }));
    fetchNotifications({ page: 0, size: LIMIT })
      .then(d => { if (alive) setState({ status: 'ready', items: d?.items || [], error: '' }); })
      .catch(e => { if (alive) setState({ status: 'error', items: [], error: e?.message || '알림을 불러오지 못했어요.' }); });
    return () => { alive = false; };
  }, []);
  useEffect(() => (open ? load() : undefined), [open, load]);

  const close = () => onToggle(null);

  /** 알림 누르기: 안 읽었으면 읽음 처리 → 링크가 있으면 이동 */
  const openItem = async n => {
    if (busy) return;
    setBusy(true);
    try {
      if (!n.read) {
        await markNotificationRead(n.id);
        notifyNotificationsChanged();
        setState(s => ({ ...s, items: s.items.map(x => (x.id === n.id ? { ...x, read: true } : x)) }));
      }
      let target = resolveNotificationLink(n);
      if (!target) return;
      const gid = Number(new URLSearchParams(target.split('?')[1] || '').get('groupId'));
      if (Number.isSafeInteger(gid) && gid > 0) {
        setUi({ selected: gid, focus: gid });
        // 예전 해산 반려 알림 링크(/operations)는 모임 절차 해산 탭으로 보정 (알림함 화면과 같은 규칙)
        const dissolveRejected = n.notifType === 'DISSOLVE_REJECTED' || n.type === 'DISSOLVE_REJECTED';
        if (dissolveRejected && target.startsWith('/operations')) target = `/procedures?groupId=${gid}&tab=dissolve`;
      }
      close();
      nav(target);
    } catch (e) {
      setState(s => ({ ...s, error: e?.message || '알림을 읽음으로 바꾸지 못했어요.' }));
    } finally {
      setBusy(false);
    }
  };

  const readAll = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await markAllNotificationsRead();
      notifyNotificationsChanged();
      setState(s => ({ ...s, items: s.items.map(x => ({ ...x, read: true })) }));
    } catch (e) {
      setState(s => ({ ...s, error: e?.message || '모두 읽음으로 바꾸지 못했어요.' }));
    } finally {
      setBusy(false);
    }
  };

  return <div className={`topnav-group topnav-notif ${open ? 'open' : ''}`}>
    <button type="button" className="top-icon notification-trigger" aria-haspopup="true" aria-expanded={open}
      aria-label={`알림, 읽지 않은 알림 ${unread}개`} onClick={() => onToggle(open ? null : 'notif')}>
      <Icon name="bell" />{unread > 0 && <span className="notification-count">{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && <div className="topnav-dropdown topnav-dropdown-right notif-panel" role="dialog" aria-label="최근 알림">
      <div className="notif-panel-head">
        <b>알림</b>
        <button type="button" className="notif-text-btn" onClick={readAll} disabled={busy || unread < 1}>모두 읽기</button>
      </div>
      <div className="notif-panel-body">
        {state.status === 'loading' && !state.items.length ? <p className="notif-panel-empty">알림을 불러오는 중이에요.</p>
          : state.status === 'error' && !state.items.length ? <p className="notif-panel-empty">{state.error} <button type="button" className="notif-text-btn" onClick={load}>다시 시도</button></p>
            : state.items.length ? state.items.map(n => (
              <button key={n.id} type="button" className={`notif-item ${n.read ? 'read' : 'unread'}`} onClick={() => openItem(n)} disabled={busy}>
                <span className="notif-dot" aria-hidden="true" />
                <span className="notif-copy">
                  <span className="notif-title">{n.title}{!n.read && <span className="sr-only"> (읽지 않음)</span>}</span>
                  <span className="notif-body">{n.body}</span>
                  <span className="notif-time">{ago(n.createdAt)}</span>
                </span>
              </button>))
              : <p className="notif-panel-empty">새 알림이 없어요.</p>}
        {state.status === 'error' && state.items.length > 0 && <p className="notif-panel-error" role="alert">{state.error}</p>}
      </div>
      <button type="button" className="notif-panel-foot" onClick={() => { close(); nav(allPath); }}>알림 전체 보기 <Icon name="right" size={14} /></button>
    </div>}
  </div>;
}
