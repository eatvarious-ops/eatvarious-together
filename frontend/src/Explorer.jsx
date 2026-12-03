import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check, ChevronRight, ChevronUp, MapPin, Plus,
  Search, SlidersHorizontal, X,
} from "lucide-react";
import CampusMap from "./CampusMap";
import { Dialog, formatDistance, useApp, PrimaryButton, SecondaryButton } from "./common";
import { explore, name, tags } from "./domain";
import { naverKey, remote } from "./store";

export default function Explorer() {
  const { idx, t, lang, db, go, auth, user, selected, setSelected,
    userLocation, locate } = useApp();
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [showHint, setShowHint] = useState(true);
  const [sorting, setSort] = useState("");
  const [draft, setDraft] = useState(null);
  const [pinId, setPinId] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [dragOffset, setDragOffset] = useState(null);
  const list = useRef(null);
  const swipe = useRef(null);
  useEffect(() => {
    const delay = setTimeout(() => setQuery(input), 450);
    return () => clearTimeout(delay);
  }, [input]);
  const sort = sorting || (query.trim() || selected.length ? "match" : "distance");
  const rows = useMemo(
    () => explore(db, { query, selected, sort, location: userLocation }),
    [db, query, selected, sort, userLocation],
  );
  const draftCount = draft === null ? 0 : explore(db, {
    query, selected: draft, sort, location: userLocation,
  }).length;
  const activePin = rows.some((row) => row.id === pinId) ? pinId : null;
  useEffect(() => {
    if (!activePin) return;
    const current = list.current?.querySelector('[aria-current="true"]');
    if (!current) return;
    const bounds = list.current.getBoundingClientRect();
    const row = current.getBoundingClientRect();
    if (row.top < bounds.top || row.bottom > bounds.bottom)
      list.current.scrollTop += row.top - bounds.top;
  }, [activePin, rows]);

  function changeInput(value) {
    setInput(value);
    if (!value) setQuery("");
    setSort("");
    setPinId(null);
  }
  function reset() {
    changeInput("");
    setSelected([]);
  }
  function updateFilters(next) {
    setSelected(next);
    setSort("");
    setPinId(null);
  }
  function openRestaurant(id) {
    setPinId(id);
    go({ page: "restaurant", id });
  }
  function addRestaurant() {
    if (user?.admin) go({ page: "intake-restaurant" });
    else auth({ page: "form", type: "restaurant" });
  }
  const editingFilters = draft !== null;
  return (
    <main className="main catalog">
      <h1 className="catalogSrOnly">
        {t("캠퍼스 식당 찾기.", "Campus food finder.")}
      </h1>
      <div style={dragOffset === null ? undefined : { "--catalog-drag-offset": dragOffset + "px" }}
        className={`catalogLayout ${expanded ? "catalogExpanded" : ""}`}>
        <div className="catalogTools">
          <form className="catalogSearch" role="search" onSubmit={(event) => {
            event.preventDefault();
            setQuery(input);
          }}>
            <Search size={20} aria-hidden="true" />
            <input
              type="text"
              enterKeyHint="search"
              aria-label={t("검색어", "Search term")}
              placeholder={t("식당 또는 메뉴 검색", "Search restaurants or menus")}
              value={input}
              onChange={(event) => changeInput(event.target.value)}
            />
            {input && (
              <button
                type="button"
                onClick={() => changeInput("")}
                aria-label={t("검색 지우기", "Clear search")}
              >
                <X size={18} />
              </button>
            )}
            <button type="button" className="filterTrigger" aria-haspopup="dialog"
              aria-label={t("식재료 조건 선택", "Ingredient filters")}
              onClick={(e) => {
                e.currentTarget.focus();
                setShowHint(false);
                setDraft(selected);
              }}>
              <SlidersHorizontal size={20} aria-hidden="true" />
              {selected.length > 0 && <span className="catalogFilterBadge" aria-hidden="true">{selected.length}</span>}
            </button>
          </form>
          {showHint && !input && !selected.length && (
            <div className="catalogHint">
              <span>{t("먹지 않는 식재료를 골라 보세요", "Choose ingredients you avoid")}</span>
              <button type="button" aria-label={t("안내 닫기", "Dismiss tip")} onClick={() => setShowHint(false)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}
          {selected.length > 0 && (
            <div className="catalogChips">
              {tags.filter((tag) => selected.includes(tag.id)).map((tag) => (
                <button key={tag.id} type="button" style={{ "--tag-color": tag.color, "--tag-bg": tag.bg }}
                  aria-label={t(`${tag.label[idx]} 해제`, `Remove ${tag.label[idx]}`)}
                  onClick={() => updateFilters(selected.filter((id) => id !== tag.id))}>
                  {tag.label[idx]} <X size={14} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="catalogMap">
            <CampusMap
              restaurants={rows}
              lang={lang}
              selectedId={activePin}
              searchOverlay
              onSelect={setPinId}
              userLocation={userLocation}
              onLocate={() => {
                setSort("distance");
                locate();
              }}
              naverKey={naverKey}
            />
          {!remote && <span className="catalogMapPreview">
            {t("체험용 데이터", "Preview data")}
          </span>}
        </div>
        <section className="catalogList" aria-labelledby="catalog-results">
          <div className="catalogHandle" aria-hidden="true"
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return;
                swipe.current = { pointerId: event.pointerId, y: event.clientY };
                setDragOffset(0);
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (swipe.current?.pointerId === event.pointerId)
                  setDragOffset(swipe.current.y - event.clientY);
              }}
              onLostPointerCapture={(event) => {
                if (swipe.current?.pointerId !== event.pointerId) return;
                swipe.current = null;
                setDragOffset(null);
              }}
              onPointerUp={(event) => {
                if (swipe.current?.pointerId !== event.pointerId) return;
                const offset = swipe.current.y - event.clientY;
                swipe.current = null;
                setDragOffset(null);
                if (Math.abs(offset) > 28) setExpanded(offset > 0);
              }}>
              <span />
          </div>
          <div className="catalogListHead">
            <h2 id="catalog-results">
              {query || selected.length ? t("검색 결과", "Results") : t("주변 식당", "Nearby")}
              {" "}<span aria-live="polite">{t(`${rows.length}곳`, String(rows.length))}</span>
            </h2>
            <div className="catalogListControls">
              <span className="catalogLocation">
                <MapPin size={14} aria-hidden="true" />
                <span>{userLocation ? t("현재 위치 기준", "Your location")
                  : t("인문대학 1동 기준", "Humanities Bldg. 1")}</span>
              </span>
                <button type="button" className="catalogExpand" aria-expanded={expanded}
                  aria-controls="catalog-list-rows"
                  aria-label={expanded ? t("목록 접기", "Collapse list") : t("목록 펼치기", "Expand list")}
                  onClick={() => setExpanded(!expanded)}>
                  <ChevronUp size={20} aria-hidden="true" />
                </button>
            </div>
          </div>
          <div id="catalog-list-rows" className={`resultRows ${expanded ? "expanded" : ""}`} ref={list}>
            {rows.map((r) => {
              const menus = r.previewMenus;
              const menuNames = menus.slice(0, 3).map((menu) => name(menu, lang)).join(", ");
              const address = idx ? r.addressEn || r.address : r.address;
              return (
                <button type="button" className="result" key={r.id}
                  aria-current={r.id === activePin ? true : undefined}
                  onClick={() => openRestaurant(r.id)}>
                  <span className="resultinfo">
                    <strong className="catalogRestaurantName">{name(r, lang)}</strong>
                    <span className="catalogResultMeta">
                      <span>{formatDistance(r.distance, t)}</span>
                      {address && <span className="catalogAddress">{address}</span>}
                    </span>
                    <span className="catalogResultMeta">
                      <b>{selected.length > 0
                        ? t(`조건 충족 ${menus.length}개`, `${menus.length} matching`)
                        : t(`메뉴 ${menus.length}개`, `${menus.length} menus`)}</b>
                      {menuNames && ` ${menuNames}`}
                    </span>
                  </span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              );
            })}
            {!rows.length && (
              <div className="catalogEmpty">
                <strong>{t("조건에 맞는 식당이 없어요", "No restaurants match your search")}</strong>
                <p>{t("조건을 줄이거나 다른 검색어를 입력해 보세요.", "Try fewer filters or another search.")}</p>
                {(query || selected.length > 0) && (
                  <SecondaryButton onClick={reset}>
                    {t("검색 및 필터 초기화", "Clear search and filters")}
                  </SecondaryButton>
                )}
              </div>
            )}
            <button type="button" className="catalogAdd" aria-labelledby="catalog-add-title" onClick={addRestaurant}>
              <span className="catalogAddIcon"><Plus size={20} aria-hidden="true" /></span>
              <span>
                <strong id="catalog-add-title">{user?.admin ? t("식당 등록", "Register restaurant") : t("식당 추가", "Add a restaurant")}</strong>
                <small>{user?.admin ? t("검색해서 바로 등록해요", "Search and register it now.")
                  : t("목록에 없는 식당을 알려 주세요", "Tell us about a missing place.")}</small>
              </span>
            </button>
          </div>
        </section>
      </div>
      {editingFilters && (
        <Dialog layout="explorer" title={t("식재료 조건", "Ingredient filters")}
          description={t("선택한 조건을 모두 만족하는 식당을 찾습니다.",
            "Find restaurants that meet all selected filters.")}
          onClose={() => setDraft(null)}
          footer={
            <>
              <p className="catalogFilterCount" aria-live="polite">
                {t("조건에 맞는 식당", "Matching restaurants")}{" "}
                <b>{t(`${draftCount}곳`, String(draftCount))}</b>
              </p>
              <div className="dialogButtons">
                <SecondaryButton onClick={() => setDraft([])}>{t("초기화", "Reset")}</SecondaryButton>
                <PrimaryButton onClick={() => {
                  updateFilters(draft);
                  setDraft(null);
                }}>{t("결과 보기", "Show results")}</PrimaryButton>
              </div>
            </>
          }>
          {[tags.slice(0, 3), tags.slice(3)].map((group, i) => (
            <fieldset className="catalogFilterGroup" key={group[0].id}>
              <legend>{i === 0 ? t("육류", "Meat") : t("그 밖의 식재료", "Other ingredients")}</legend>
              <div className="catalogFilterChoices">
                {group.map((tag) => {
                  const on = draft.includes(tag.id);
                  return (
                    <button type="button" key={tag.id} role="checkbox" aria-checked={on}
                      style={{ "--tag-color": tag.color, "--tag-bg": tag.bg }}
                      onClick={() => setDraft((ids) => ids.includes(tag.id)
                        ? ids.filter((id) => id !== tag.id) : [...ids, tag.id])}>
                      {on && <Check size={18} strokeWidth={2.5} aria-hidden="true" />}
                      {tag.label[idx]}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </Dialog>
      )}
    </main>
  );
}
