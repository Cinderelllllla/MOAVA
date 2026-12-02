import { useCallback, useEffect, useState } from 'react';
import { groups } from '../api';
import { getAccessToken } from '../api/auth';

let myGroupsCache = null;

/** 모임을 만들거나 가입·탈퇴한 뒤 부른다: 다음에 목록을 쓰는 화면이 서버에서 새로 받아 오게 한다 (MOA-105) */
export function invalidateMyGroups() {
  myGroupsCache = null;
}

function fetchMyGroups(force = false) {
  const token = getAccessToken();
  if (!token) {
    myGroupsCache = null;
    return groups.fetchMyGroups();
  }

  if (myGroupsCache?.token === token) {
    if (myGroupsCache.promise) return myGroupsCache.promise;
    if (!force && myGroupsCache.items !== null) {
      return Promise.resolve(myGroupsCache.items);
    }
  }

  const entry = { token, items: null, promise: null };
  entry.promise = groups.fetchMyGroups()
    .then(items => {
      if (myGroupsCache === entry) {
        entry.items = items;
        entry.promise = null;
      }
      return items;
    })
    .catch(error => {
      if (myGroupsCache === entry) myGroupsCache = null;
      throw error;
    });
  myGroupsCache = entry;
  return entry.promise;
}

/**
 * 내 계모임 목록(서버 GET /api/groups/my, 지금은 "내가 만든 모임"만 옴).
 * 반환: { status: 'loading' | 'ready' | 'error', items, error, reload }
 * 실패해도 목업 데이터로 대체하지 않는다. reload() 로 페이지 새로고침 없이 다시 불러온다.
 */
export default function useMyGroups() {
  const [state, setState] = useState({ status: 'loading', items: [], error: '' });
  const [key, setKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setState(s => ({ ...s, status: 'loading', error: '' }));
    fetchMyGroups(key > 0)
      .then(items => { if (alive) setState({ status: 'ready', items, error: '' }); })
      .catch(e => { if (alive) setState({ status: 'error', items: [], error: e.message || '내 계모임을 불러오지 못했어요.' }); });
    return () => { alive = false; };
  }, [key]);

  const reload = useCallback(() => setKey(k => k + 1), []);
  return { ...state, reload };
}
