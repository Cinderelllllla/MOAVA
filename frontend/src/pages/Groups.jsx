/* S06 지역 계모임 찾기 · 지도 — /groups · F11~F14 F16 (GET /api/groups 실 서버 + Kakao Maps 연동) */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../common/store';
import { groups } from '../api';
import { PageHead, Card, Select, Input } from '../components/ui';
import { GroupInfo, InlineSimulator, LoadState, groupMemberCounts } from '../components/shared';
import KakaoGroupMap, { resolvePinMeta } from '../components/map/KakaoGroupMap';
import RegionSelector from '../components/RegionSelector';
import Icon from '../components/Icon';
import { buildServerRegionQuery, matchesRegionFilter } from '../common/regions';

const PURPOSE_OPTIONS = ['전체', '목돈 마련', '재테크', '친목', '창업', '여행'];

export default function Groups() {
  const { ui, setUi } = useApp();
  const [activePin, setActivePin] = useState(null);
  const [pinGroupIndex, setPinGroupIndex] = useState(0);
  const [mapFocusRequest, setMapFocusRequest] = useState(0);
  const [showDetails, setShowDetails] = useState(false);
  const detailsRef = useRef(null);
  const [sim, setSim] = useState(null);

  const [allGroups, setAllGroups] = useState([]);
  const [allStatus, setAllStatus] = useState('loading'); // loading | ready | error
  const [allError, setAllError] = useState('');

  const [filteredGroups, setFilteredGroups] = useState([]);
  const [filterStatus, setFilterStatus] = useState('ready'); // loading | ready | error
  const [filterError, setFilterError] = useState('');

  const [reloadTick, setReloadTick] = useState(0);
  const prevSearchRef = useRef(ui.search);

  const regionSido = ui.regionSido || '전체';
  const regionSigungu = ui.regionSigungu || '전체';
  const regionDong = ui.regionDong || '전체';

  const hasActiveFilter =
    regionSido !== '전체' ||
    regionSigungu !== '전체' ||
    regionDong !== '전체' ||
    ui.purpose !== '전체' ||
    String(ui.search || '').trim() !== '';

  // 1) 전체 공개 모임 1회 조회 (기본 지도·목록 표시)
  useEffect(() => {
    let cancelled = false;
    setAllStatus('loading');
    setAllError('');

    groups
      .fetchPublicGroups()
      .then((items) => {
        if (cancelled) return;
        setAllGroups(items);
        setAllStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setAllGroups([]);
        setAllStatus('error');
        setAllError(err?.message || '공개 모임 목록을 불러오지 못했어요.');
      });

    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  // 2) 필터가 적용된 경우 서버 API(GET /api/groups?region=&purpose=&q=) 조회 + 시/도·시/군/구·읍/면/동 정밀 매칭
  useEffect(() => {
    const searchChanged = prevSearchRef.current !== ui.search;
    prevSearchRef.current = ui.search;

    if (!hasActiveFilter) {
      setFilterStatus('ready');
      setFilterError('');
      return;
    }

    let cancelled = false;
    setFilterStatus('loading');
    setFilterError('');

    const regionFilter = {
      sido: regionSido,
      sigungu: regionSigungu,
      dong: regionDong,
    };
    const serverRegionQuery = buildServerRegionQuery(regionFilter);

    const runFetch = () => {
      groups
        .fetchPublicGroups({
          region: serverRegionQuery || '전체',
          purpose: ui.purpose,
          q: ui.search,
        })
        .then((items) => {
          if (cancelled) return;
          const matched = items.filter((g) => matchesRegionFilter(g, regionFilter));
          setFilteredGroups(matched);
          setFilterStatus('ready');
        })
        .catch((err) => {
          if (cancelled) return;
          setFilteredGroups([]);
          setFilterStatus('error');
          setFilterError(err?.message || '공개 모임 검색에 실패했어요.');
        });
    };

    if (searchChanged) {
      const timerId = window.setTimeout(runFetch, 200);
      return () => {
        cancelled = true;
        window.clearTimeout(timerId);
      };
    }

    runFetch();
    return () => {
      cancelled = true;
    };
  }, [hasActiveFilter, regionSido, regionSigungu, regionDong, ui.purpose, ui.search, reloadTick]);

  const reload = useCallback(() => {
    setReloadTick((n) => n + 1);
  }, []);

  const list = hasActiveFilter ? filteredGroups : allGroups;
  const listStatus = hasActiveFilter
    ? (allStatus === 'error' && filterStatus !== 'ready' ? 'error' : filterStatus)
    : allStatus;
  const listError = hasActiveFilter ? (filterError || allError) : allError;

  const pinGroups = useMemo(
    () => (activePin ? list.filter((g) => resolvePinMeta(g).key === activePin.pinKey) : []),
    [activePin, list]
  );

  const chosen = useMemo(() => {
    return list.find((g) => g.id === ui.focus) || null;
  }, [list, ui.focus]);

  const resetFilters = () => {
    setUi({
      region: '전체',
      regionSido: '전체',
      regionSigungu: '전체',
      regionDong: '전체',
      purpose: '전체',
      search: '',
    });
  };

  const select = (id, keepPinPreview = false) => {
    if (!keepPinPreview) {
      setActivePin(null);
    } else {
      const selectedPinIndex = pinGroups.findIndex((g) => g.id === id);
      if (selectedPinIndex >= 0) setPinGroupIndex(selectedPinIndex);
    }
    const inCurrentList = list.some((g) => g.id === id);
    if (!inCurrentList) {
      setUi({
        region: '전체',
        regionSido: '전체',
        regionSigungu: '전체',
        regionDong: '전체',
        purpose: '전체',
        search: '',
        focus: id,
      });
    } else {
      setUi({ focus: id });
    }
  };

  const handleSelectPin = (region, regionGroups, pinKey) => {
    setActivePin({ region, pinKey });
    setPinGroupIndex(0);
    setShowDetails(false);
    setSim(null);
    if (regionGroups[0]) select(regionGroups[0].id, true);
  };

  const selectFromList = (group) => {
    if (chosen?.id === group.id) {
      setUi({ focus: null });
      setActivePin(null);
      setShowDetails(false);
      setSim(null);
      return;
    }

    const meta = resolvePinMeta(group);
    const groupsInPin = list.filter((item) => resolvePinMeta(item).key === meta.key);
    setActivePin({ region: meta.title, pinKey: meta.key });
    setPinGroupIndex(Math.max(0, groupsInPin.findIndex((item) => item.id === group.id)));
    select(group.id, true);
    setShowDetails(true);
    setSim(null);
    setMapFocusRequest((request) => request + 1);
  };

  const showGroupDetails = (id) => {
    const group = list.find((item) => item.id === id);
    if (!group) return;
    if (chosen?.id !== id) select(id, true);
    setShowDetails(true);
    setSim(null);
  };

  // 상세정보가 열리면 그 자리로 스크롤해서 바로 보이게 한다 (목록·지도 어디서 열어도 같음, MOA-105)
  useEffect(() => {
    if (showDetails && chosen) detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [showDetails, chosen?.id]);

  const handlePinGroupChange = (index) => {
    const nextGroup = pinGroups[index];
    if (!nextGroup) return;
    setPinGroupIndex(index);
    setUi({ focus: nextGroup.id });
  };

  return (
    <>
      <PageHead
        kicker="LOCAL COMMUNITY"
        title="계모임 찾기"
        sub="시/도 · 시/군/구 · 읍/면/동을 선택하거나 지도 핀을 눌러 해당 지역의 공개 모임을 확인하세요."
      />
      <Card>
        <div className="form-row">
          <RegionSelector
            mode="filter"
            namePrefix="mapFilter"
            sido={regionSido}
            sigungu={regionSigungu}
            dong={regionDong}
            onChange={({ sido, sigungu, dong }) =>
              setUi({
                regionSido: sido,
                regionSigungu: sigungu,
                regionDong: dong,
                region: dong !== '전체' ? dong : sigungu !== '전체' ? sigungu : sido,
              })
            }
          />
          <Select
            label="목적"
            name="purpose"
            options={PURPOSE_OPTIONS}
            value={ui.purpose}
            onChange={(e) => setUi({ purpose: e.target.value })}
          />
          <Input
            label="모임명 검색"
            name="search"
            type="search"
            placeholder="모임명으로 검색"
            value={ui.search}
            onChange={(e) => setUi({ search: e.target.value })}
          />
          <button
            type="button"
            className="btn soft reset-map-filters"
            onClick={resetFilters}
          >
            초기화
          </button>
        </div>
      </Card>

      <div className="matching-layout section matching-layout-two">
        <section className="matching-info">
          <Card>
            <h2>검색된 모임</h2>
            <div className="group-browser-body">
              <LoadState
                status={listStatus}
                error={listError}
                onRetry={reload}
                loadingText="공개 모임 정보를 불러오는 중이에요."
              >
                {list.length ? (
                  <>
                    <section className="filtered-group-panel" aria-label="검색된 모임">
                      <div className="filtered-group-heading">
                        <span>모임을 누르면 지도에서 위치를 보여 주고, 아래에 상세정보가 열려요.</span>
                        <span>{list.length}개</span>
                      </div>
                      <div className="filtered-group-list">
                        {list.map((g) => {
                          // 모집 중인 모임만 목록에 뜨므로 상태 칩은 빼고, 참여 인원을 모임명 옆에 둔다 (MOA-105)
                          const { current, max } = groupMemberCounts(g);
                          return (
                          <button
                            key={g.id}
                            type="button"
                            className={`filtered-group-option${chosen?.id === g.id ? ' selected' : ''}`}
                            aria-pressed={chosen?.id === g.id}
                            onClick={() => selectFromList(g)}
                          >
                            <span className="filtered-group-option-main">
                              <span className="filtered-group-option-title">
                                <strong>{g.title}</strong>
                                <span className="filtered-group-count">{current}/{max}명</span>
                              </span>
                              <span className="muted mini">{g.region} · {g.purpose}</span>
                            </span>
                            <span className="filtered-group-more">
                              {chosen?.id === g.id && showDetails ? '보는 중' : '상세 보기'}
                              <Icon name="right" size={14} />
                            </span>
                          </button>
                          );
                        })}
                      </div>
                    </section>
                    {showDetails && chosen && (
                      <section ref={detailsRef} className="selected-group-details" aria-label="선택한 모임 상세정보">
                        <div className="selected-group-details-heading">
                          <h3>모임 상세정보</h3>
                          <button
                            type="button"
                            className="btn small soft"
                            onClick={() => {
                              setShowDetails(false);
                              setSim(null);
                            }}
                          >
                            닫기
                          </button>
                        </div>
                        {sim
                          ? <InlineSimulator g={sim} onClose={() => setSim(null)} />
                          : <GroupInfo g={chosen} onSim={setSim} />}
                      </section>
                    )}
                  </>
                ) : (
                  <div className="group-info-empty">
                    <h3>조건에 맞는 공개 모임이 없어요</h3>
                    <p>필터를 초기화하거나 다른 지역·목적으로 찾아보세요.</p>
                  </div>
                )}
              </LoadState>
            </div>
          </Card>
        </section>

        <section className="matching-map">
          <Card>
            <div className="map-title-row">
              <div>
                <h2>우리 동네 계모임 지도</h2>
                <p className="muted mini" aria-live="polite">
                  {listStatus === 'loading'
                    ? '공개 모임을 검색하는 중이에요...'
                    : hasActiveFilter
                      ? `검색 결과 ${list.length}건`
                      : `공개 모임 총 ${list.length}건`}
                </p>
              </div>
            </div>
            {listStatus === 'error' ? (
              <LoadState status="error" error={listError} onRetry={reload} />
            ) : (
              <KakaoGroupMap
                groups={list}
                focusId={chosen?.id ?? null}
                focusRequestId={mapFocusRequest}
                regionFilter={{ sido: regionSido, sigungu: regionSigungu, dong: regionDong }}
                onSelectRegion={handleSelectPin}
                onSelectGroup={showGroupDetails}
                pinPreview={
                  activePin && pinGroups.length
                    ? {
                        region: activePin.region,
                        groups: pinGroups,
                        selectedIndex: Math.min(pinGroupIndex, pinGroups.length - 1),
                      }
                    : null
                }
                onPreviewIndexChange={handlePinGroupChange}
                onClosePinPreview={() => setActivePin(null)}
              />
            )}
            <p className="muted mini">
              {listStatus === 'loading'
                ? '공개 모임 목록을 불러오고 있어요...'
                : '핀의 숫자는 해당 동(또는 시/군/구)에 등록된 공개 모임 수입니다.'}
            </p>
          </Card>
        </section>
      </div>

    </>
  );
}
