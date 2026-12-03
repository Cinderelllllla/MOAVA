/* 모임 경고 — /warnings (MOA-105, 모임 절차에서 분리)
   회원: 나의 누적 경고 / 모임장: 회원 경고 · 강제 탈퇴 (F30). 화면 내용은 모임 절차의 WarningCard 를 그대로 쓴다.
   모임 선택은 상단 모임 탭 · 제목 옆 선택 칸(?groupId=)으로 한다. */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { groups as G } from '../api';
import { PageHead, Card, Empty } from '../components/ui';
import ManageTabs, { ManageGate } from '../components/ManageTabs';
import { LoadState } from '../components/shared';
import { WarningCard } from './Procedures';

export default function Warnings() {
  const [params] = useSearchParams();
  const groupId = Number(params.get('groupId')) || null;
  // 모임장 여부·해산 여부는 운영 규칙 조회 응답(leader, groupStatus)으로 판단한다 (모임 절차와 같은 방식)
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [key, setKey] = useState(0);
  useEffect(() => {
    if (!groupId) return undefined;
    let alive = true;
    setState(s => ({ ...s, status: 'loading', error: '' }));
    G.fetchRules(groupId)
      .then(data => { if (alive) setState({ status: 'ready', data, error: '' }); })
      .catch(e => { if (alive) setState({ status: 'error', data: null, error: e?.message || '모임 정보를 불러오지 못했어요.' }); });
    return () => { alive = false; };
  }, [groupId, key]);

  const info = state.data;
  return <>
    <PageHead kicker="GROUP WARNINGS" title="경고" pose="waiting"
      sub={info?.leader ? '회원에게 경고를 주거나 강제 탈퇴를 진행해요. 경고는 모임별 최대 2회예요.' : '이 모임에서 받은 경고를 확인해요. 경고는 모임별 최대 2회예요.'} />
    {/* 모임 관리 탭 줄 (MOA-105) */}
    <ManageTabs current="warnings" />
    {!groupId ? <Card><Empty pose={false}>위쪽에서 모임을 골라 주세요.</Empty></Card>
      : <ManageGate groupId={groupId}>
        {state.status !== 'ready' ? <Card><LoadState status={state.status} error={state.error} onRetry={() => setKey(k => k + 1)} loadingText="경고 정보를 불러오는 중이에요." /></Card>
          : <WarningCard key={groupId} groupId={groupId} leader={!!info?.leader} dissolved={['DISSOLVED', 'DISSOLVE_PENDING'].includes(info?.groupStatus)} />}
      </ManageGate>}
  </>;
}
