/* S13 알림함 · S14 내 정보 (고객센터·신고는 SupportReportPage · AdminSupportReportsPage) */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../common/store';
import { auth, fetchNotifications, fetchUnreadNotificationCount, markNotificationRead, markAllNotificationsRead, hideNotifications } from '../api';
import { PageHead, Card, Input, Empty } from '../components/ui';
import { notifyNotificationsChanged, isInternalLink, resolveNotificationLink } from '../common/notificationEvents';
import RegionSelector from '../components/RegionSelector';
import { parseRegionFromServer } from '../common/regions';
import { askConfirm, askText } from '../components/PromptDialog';
import Pager, { pageSlice } from '../components/Pager';

/* ---- 알림 (F35) — 서버 알림함 API(/api/v1/notifications) 연동 ----
 * 안 읽은 알림(read=N)과 읽은 알림(read=Y)을 서버에서 따로 받아 온다.
 * "읽지 않은 알림 N건"은 상단 배지와 같은 서버 unread-count 값을 쓴다. */
const FETCH_SIZE = 50;     // 서버에 한 번에 요청하는 개수 (서버 최대 50)
const MAX_FETCH_PAGES = 40; // 안전장치: 최대 2000건까지만 받는다
const LIST_PAGE_SIZE = 10;  // 화면 한 페이지에 보여 줄 알림 수 (MOA-105)
const EMPTY_LIST = { items: [] };
/** 최신순(createdAt, id 내림차순) 정렬 + id 중복 제거 */
const mergeById = (...lists) => {
  const map = new Map();

  lists.flat(Infinity).forEach(n => {
    if (!n || n.id == null) return;
    if (!map.has(n.id)) map.set(n.id, n);
  });

  return [...map.values()].sort(
    (a, b) =>
      String(b.createdAt).localeCompare(String(a.createdAt)) ||
      b.id - a.id
  );
};
/** 서버 시각("2026-11-19T10:24:00") → "11.19 10:24" (올해가 아니면 연도 포함) */
const fmtTime = v => {
  if (!v) return '';
  const d = new Date(v); if (Number.isNaN(d.getTime())) return String(v);
  const p = n => String(n).padStart(2, '0');
  const md = `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  return d.getFullYear() === new Date().getFullYear() ? md : `${d.getFullYear()}.${md}`;
};
/** read('N'|'Y') 목록을 끝까지 받아 온다. 서버가 전체 개수를 주지 않아서, 받은 뒤 화면에서 10개씩 페이지를 나눈다 (MOA-105) */
const fetchAll = async read => {
  const pages = [];
  for (let page = 0; page < MAX_FETCH_PAGES; page += 1) {
    const data = await fetchNotifications({ read, page, size: FETCH_SIZE });
    pages.push(data?.items || []);
    if (!data?.hasNext) break;
  }
  return { items: mergeById(pages) };
};

/** 알림 한 줄. 링크가 있는 알림만 제목·본문 클릭(제목은 키보드 Enter/Space)으로 이동, 링크 없는 알림은 '읽음' 버튼 */
function NotificationItem({ n, checked, onToggle, onOpen, onRead }) {
  const linked = isInternalLink(n.linkPage);
  const onKey = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(n); } };
  return (
    <div className={`list-item notice-row ${n.read ? 'notice-read' : ''}`}>
      <div className="item-head">
        <div className="actions" style={{ margin: 0 }}>
          {/* 안 읽은 알림은 파란 점, 읽은 알림은 같은 자리에 삭제용 체크박스 (MOA-105) */}
          {n.read
            ? <input type="checkbox" className="notice-check" checked={checked} onChange={() => onToggle(n.id)} aria-label={`${n.title} 삭제 선택`} />
            : <span className="notice-dot" aria-hidden="true" />}
          {linked
            ? <b role="link" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => onOpen(n)} onKeyDown={onKey}>{n.title}</b>
            : <b>{n.title}</b>}
          {!n.read && <span className="sr-only">읽지 않음</span>}
        </div>
        <small className="muted">{fmtTime(n.createdAt)}</small>
      </div>
      <p className="muted" style={linked ? { cursor: 'pointer' } : undefined} onClick={linked ? () => onOpen(n) : undefined}>{n.body}</p>
      {!n.read && !linked && <button className="btn small soft" onClick={() => onRead(n)}>읽음</button>}
    </div>
  );
}

export function Notifications() {
  const { isAdmin, run, setUi } = useApp();
  const nav = useNavigate();
  const [unread, setUnread] = useState(EMPTY_LIST), [read, setRead] = useState(EMPTY_LIST);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [sel, setSel] = useState([]);
  // 페이지 (0부터): 안 읽은 알림 · 읽은 알림 각각 10개씩
  const [pageN, setPageN] = useState(0), [pageY, setPageY] = useState(0);
  const pagesN = Math.ceil(unread.items.length / LIST_PAGE_SIZE), pagesY = Math.ceil(read.items.length / LIST_PAGE_SIZE);
  // 읽음 처리·삭제로 개수가 줄어 지금 페이지가 비면 마지막 페이지로
  useEffect(() => { if (pageN > 0 && pageN >= pagesN) setPageN(Math.max(0, pagesN - 1)); }, [pageN, pagesN]);
  useEffect(() => { if (pageY > 0 && pageY >= pagesY) setPageY(Math.max(0, pagesY - 1)); }, [pageY, pagesY]);
  const busyRef = useRef(new Set());       // 읽음 요청 중인 알림 id (중복 클릭 방지)

  const reload = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [u, r, count] = await Promise.all([fetchAll('N'), fetchAll('Y'), fetchUnreadNotificationCount()]);
      setUnread(u); setRead(r); setUnreadTotal(count);
    } catch (e) {
      setError(e.message || '알림을 불러오지 못했어요.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const afterChange = async () => { setSel([]); await reload(); notifyNotificationsChanged(); };

  /** 읽음 처리 후 화면에서 '읽음' 목록으로 옮긴다. 이미 요청 중이면 무시 */
  const markRead = async n => {
    if (n.read) return true;
    if (busyRef.current.has(n.id)) return false;
    busyRef.current.add(n.id);
    try {
      const r = await run(() => markNotificationRead(n.id));
      if (!r.ok) return false;
      // 읽음 처리된 알림의 삭제 선택 상태 해제
      setSel(prev => prev.filter(id => id !== n.id));
      setUnread(prev => ({ ...prev, items: prev.items.filter(x => x.id !== n.id) }));
      setRead(prev => ({ ...prev, items: mergeById([{ ...n, read: true }], prev.items) }));
      setUnreadTotal(c => Math.max(0, c - 1));
      notifyNotificationsChanged();
      return true;
    } finally { busyRef.current.delete(n.id); }
  };

  /** 링크 알림 클릭: 읽음 처리 → 앱 내부 경로로만 이동. ?groupId= 가 있으면 그 모임을 선택해 둔다 */
  const open = async n => {
    const resolvedLink = resolveNotificationLink(n);
    if (!resolvedLink) return;
    if (!(await markRead(n))) return;
    let targetPath = resolvedLink;
    const params = new URLSearchParams(
      targetPath.split('?')[1] || ''
    );
    const gid = Number(params.get('groupId'));

    if (Number.isSafeInteger(gid) && gid > 0) {
      setUi({ selected: gid, focus: gid });
      const isDissolveRejected =
        n.notifType === 'DISSOLVE_REJECTED' ||
        n.type === 'DISSOLVE_REJECTED' ||
        String(n.title || '').includes('해산 신청 반려') ||
        String(n.title || '').includes('해산 신청이 반려');
      if (isDissolveRejected && targetPath.startsWith('/operations')) {
        targetPath = `/procedures?groupId=${gid}&tab=dissolve`;
      }
      // 구 '확인할 납입 증빙' 알림(/evidence 저장분)은 증빙 목록이 있는 모임 상세 납입 카드로 보정
      const isProofPending = n.notifType === 'PROOF_PENDING' || n.type === 'PROOF_PENDING';
      if (isProofPending && targetPath.startsWith('/evidence')) {
        targetPath = `/operations?groupId=${gid}&section=proofs`;
      }
    }
    // 서버에서 전달한 알림 이동 경로 사용 (구 해산 반려 링크는 모임 절차 해산 탭으로 보정)
    nav(targetPath);
  };
  const readAll = async () => { const r = await run(() => markAllNotificationsRead(), '모두 읽음으로 표시했어요.'); if (r.ok) afterChange(); };
  const hide = async () => {
    const r = await run(() => hideNotifications(sel), `${sel.length}개 알림을 삭제했어요.`);
    if (r.ok) afterChange();
  };
  const toggle = useCallback(id => setSel(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])), []);
  const row = n => <NotificationItem key={n.id} n={n} checked={sel.includes(n.id)} onToggle={toggle} onOpen={open} onRead={markRead} />;
  const empty = !unread.items.length && !read.items.length;

  return <><PageHead kicker="NOTIFICATION CENTER" title={isAdmin ? '관리자 알림' : '내 알림함'} sub="알림을 누르면 읽음 처리되고 관련 화면으로 이동합니다.">
      <button className="btn soft" onClick={readAll} disabled={!unreadTotal}>모두 읽기</button>
      <button className="btn danger" onClick={hide} disabled={!sel.length}>선택 삭제{sel.length ? ` (${sel.length})` : ''}</button>
    </PageHead>
    <Card>
      {error && <p className="warning" role="alert">{error} <button className="btn small soft" onClick={reload}>다시 시도</button></p>}
      {loading && empty ? <Empty pose="settle">알림을 불러오는 중이에요…</Empty> : <>
        <h2>읽지 않은 알림 <small className="muted">{unreadTotal}건</small></h2>
        <div className="list">{unread.items.length ? pageSlice(unread.items, pageN, LIST_PAGE_SIZE).map(row) : <Empty pose="checkin">아직 읽을 알림이 없습니다.</Empty>}</div>
        <Pager page={pageN} totalPages={pagesN} onChange={setPageN} />
        <div className="divider" />
        <h2>읽음 <small className="muted">{read.items.length}건</small></h2>
        {/* 삭제 안내는 '읽음' 제목 바로 밑으로 (MOA-105) */}
        <p className="muted mini notice-read-hint">
          {isAdmin
            ? '읽은 알림은 체크해서 삭제할 수 있어요. 선택 삭제한 알림은 관리자 알림함에서만 사라지고, 플랫폼 운영 기록은 그대로 남아요.'
            : '읽은 알림은 체크해서 삭제할 수 있어요. 선택 삭제한 알림은 내 알림함에서만 사라지고, 모임 운영 기록은 그대로 남아요.'}
        </p>
        <div className="list">{read.items.length ? pageSlice(read.items, pageY, LIST_PAGE_SIZE).map(row) : <Empty pose={false}>읽은 알림이 없습니다.</Empty>}</div>
        <Pager page={pageY} totalPages={pagesY} onChange={setPageY} />
      </>}
    </Card></>;
}

/* ---- 내 정보 (F03 F04) ---- */
export function Account() {
  const { user, run } = useApp();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState(false);

  const parsedRegion = parseRegionFromServer(user?.regionSido, user?.regionSigungu, user?.regionDong);

  // 서버(/api/auth/me)에서 내려준 전화번호를 로컬 state 로 유지해 수정 시 재입력을 강제하지 않는다.
  // 전화번호는 개인정보라 브라우저에 저장하지 않는다(client.js setServerMember) → 화면을 열 때마다 서버에서 받아 온다.
  // 받는 중·실패·정말 없음을 구분해 보여 준다 (MOA-105: 실패해도 '등록된 번호가 없어요'로 보이던 문제)
  const [serverPhone, setServerPhone] = useState(user?.phone || '');
  const [phoneStatus, setPhoneStatus] = useState('loading');   // loading | ready | error
  const [phoneKey, setPhoneKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setPhoneStatus('loading');
    auth.refreshMe()
      .then(me => {
        if (!alive) return;
        setPhoneStatus('ready');
        if (me?.phone) {
          setServerPhone(me.phone);
          // 수정 폼이 이미 열려 있고 전화번호가 비어 있으면 채워 넣는다.
          setForm(prev => (prev.phone ? prev : { ...prev, phone: me.phone }));
        }
      })
      .catch(() => { if (alive) setPhoneStatus('error'); });
    return () => { alive = false; };
  }, [phoneKey]);

  const buildInitialForm = () => {
    const r = parseRegionFromServer(user?.regionSido, user?.regionSigungu, user?.regionDong);
    return {
      name: user?.name || '',
      email: user?.email || '',
      phone: serverPhone || user?.phone || '',
      regionSido: r.sido,
      regionSigungu: r.sigungu,
      regionDong: r.dong
    };
  };

  const [form, setForm] = useState(buildInitialForm);
  const change = key => e => {
    setForm(prev => ({
      ...prev,
      [key]: e.target.value
    }));
  };

  const isSocialOnly = Boolean(user?.signupType && user.signupType !== 'EMAIL');

  // 수정 화면은 비밀번호를 확인해야 열린다 (MOA-105). 간편 로그인 가입은 비밀번호가 없어 바로 연다
  const startEditing = async () => {
    if (opening) return;
    if (!isSocialOnly) {
      const pw = await askText({
        title: '비밀번호 확인',
        message: '개인정보를 수정하려면 현재 비밀번호를 입력해 주세요.',
        inputType: 'password',
        placeholder: '현재 비밀번호',
        required: true,
        confirmText: '확인',
      });
      if (pw == null) return;
      setOpening(true);
      try {
        const r = await run(() => auth.verifyPassword(pw));
        if (!r.ok) return;
      } finally {
        setOpening(false);
      }
    }
    setForm(buildInitialForm());
    setEditing(true);
  };

  const handleUpdate = async e => {
    e.preventDefault();
    if (saving) return;
    // 저장 전에 한 번 확인 (MOA-105)
    if (!(await askConfirm('정말 수정하시겠습니까?\n\n입력한 이름·전화번호·활동 지역으로 내 정보를 바꿔요.'))) return;
    setSaving(true);
    try {
      // 이메일은 바꿀 수 없다 — 지금 이메일 그대로 보낸다
      const result = await run(() => auth.updateAccount({ ...form, email: user?.email || form.email }), '회원정보가 수정되었습니다.');
      if (result.ok) {
        // 저장한 전화번호를 바로 보여 준다 (전화번호는 브라우저에 저장되지 않아 따로 갱신해야 함, MOA-105)
        setServerPhone(result.value?.phone || form.phone.trim());
        setPhoneStatus('ready');
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const cancelUpdate = () => {
    setForm(buildInitialForm());
    setEditing(false);
  };

  const regionText = [parsedRegion.sido, parsedRegion.sigungu, parsedRegion.dong].filter(v => v && v !== '전체').join(' ')
    + (parsedRegion.dong && parsedRegion.dong !== '전체' ? '' : ' (읍/면/동은 수정에서 선택할 수 있어요)');

  return <><PageHead kicker="MY ACCOUNT" title="내 정보 · 개인정보" sub="활동 지역 등 계정 정보를 확인합니다." />
    <Card>{editing ? (<form onSubmit={handleUpdate}><h2>회원정보 수정</h2>
      <div className="form-grid">
        <Input label="이름" name="name" value={form.name} onChange={change('name')} required />
        {/* 이메일은 로그인 아이디라 바꿀 수 없다 (MOA-105) */}
        <InfoField label="이메일 (변경 불가)" value={user?.email || ''} />
        <Input label="전화번호" name="phone" type="tel" placeholder="010-0000-0000" value={form.phone} onChange={change('phone')} required />
        <RegionSelector
          mode="required"
          namePrefix="accountRegion"
          sido={form.regionSido}
          sigungu={form.regionSigungu}
          dong={form.regionDong}
          disabled={saving}
          onChange={({ sido, sigungu, dong }) =>
            setForm(prev => ({
              ...prev,
              regionSido: sido,
              regionSigungu: sigungu,
              regionDong: dong
            }))
          }
        />
      </div>
      <p className="info mini">전화번호는 암호화되어 서버에 저장됩니다.</p>
      <div className="actions">
        <button className="btn primary" type="submit" disabled={saving}>{saving ? '저장 중...' : '수정 완료'}</button>
        <button className="btn soft" type="button" onClick={cancelUpdate} disabled={saving}>취소</button>
      </div>
    </form>) : (
      <><h2>회원 정보</h2>
        {/* 보기 전용: 입력칸처럼 눌리지 않고 글자 복사만 된다. 한 줄에 하나씩 세로로 (MOA-105) */}
        <div className="info-list">
          <InfoField label="이름" value={user?.name || ''} />
          <InfoField label="이메일" value={user?.email || ''} />
          <InfoField label="전화번호" value={serverPhone || user?.phone || (
            phoneStatus === 'loading' ? '불러오는 중…'
              : phoneStatus === 'error'
                ? <>불러오지 못했어요 <button type="button" className="btn small soft" style={{ marginLeft: 8 }} onClick={() => setPhoneKey(k => k + 1)}>다시 시도</button></>
                : '등록된 번호가 없어요')} />
          <InfoField label="활동 지역" value={regionText} />
        </div>
        <div className="actions">
          <button className="btn primary" type="button" onClick={startEditing} disabled={opening}>{opening ? '확인 중...' : '내 정보 수정'}</button></div></>)}
    {/* 회원 탈퇴는 고객센터 FAQ '회원 탈퇴는 어떻게 하나요?'로 옮겼다. 화면 테마는 상단 해·달 버튼으로 바꾼다 (MOA-105) */}
    </Card></>;
}

/** 보기 전용 칸: 입력칸과 같은 모양이지만 눌러도 커서가 생기지 않고, 글자는 드래그해서 복사할 수 있다 */
function InfoField({ label, value }) {
  return <div className="field">
    <span className="field-label">{label}</span>
    <div className="info-field">{value}</div>
  </div>;
}
