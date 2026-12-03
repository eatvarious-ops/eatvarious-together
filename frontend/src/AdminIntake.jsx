// Reviewer intake (PRD 4.3.1, INP-10~12): find a restaurant by name, register
// menus read from a menu-board photo, and fill ingredients in one grid.
// Every save is a normal report approved by the same reviewer.
import React, { useRef, useState } from "react";
import { Search, MapPin, ImagePlus, Plus, Check, X } from "lucide-react";
import { fields, ingredients, methods, states, name, norm, distance } from "./domain";
import CampusMap, { inCampus } from "./CampusMap";
import { FlowBar, Label, SelectField, useApp, message, PrimaryButton, SecondaryButton, ActionFooter } from "./common";
import { searchPlaces, extractMenus, registerAsAdmin, review, naverKey } from "./store";
import "./admin-intake.css";

// Printed-label marks from the latest extraction, handed to the ingredient grid.
const pendingMarks = new Map();
const ingredientOptions = ["unknown", "yes", "no"];
const markKey = (user, restaurant) => `${user.id}:${restaurant.id}`;
const createMenuRow = (menu = {}) => ({
  id: crypto.randomUUID(), ko: menu.ko || "", en: menu.en || "", on: true,
});

function Notice({ text, tone = "error" }) {
  if (!text) return null;
  return tone === "error" ? <p className="errorbanner" role="alert">{text}</p>
    : <p className="intakeNotice" role="status">{text}</p>;
}
function IntakeHeading({ restaurant, detail }) {
  const { t, lang } = useApp();
  return (
    restaurant && (
        <div className="intakeHeading">
          <p>{t("대상 식당", "Restaurant")}</p>
          <h1>{name(restaurant, lang)}</h1>
          {detail && <p>{detail}</p>}
        </div>
    )
  );
}
function MissingRestaurant({ title }) {
  const { t } = useApp();
  return <main className="flowScreen intakeScreen">
    <FlowBar title={title} />
    <p className="flowContent">{t("해당 식당 정보를 찾을 수 없습니다.", "Restaurant not found.")}</p>
  </main>;
}
function useIntakeRegistration() {
  const { user, refresh } = useApp();
  const attempts = useRef(new Map());
  return async (key, data) => {
    const signature = JSON.stringify(data);
    let entry = attempts.current.get(key);
    if (entry?.signature !== signature) {
      const report = {
        id: crypto.randomUUID(), ...data,
        rid: data.rid || crypto.randomUUID(),
        mid: data.type === "menu" ? crypto.randomUUID() : data.mid || null,
        photo: "",
      };
      entry = { signature, report, status: "" };
      attempts.current.set(key, entry);
    }
    const keys = Object.keys(entry.report.changes);
    if (entry.status === "approved") return entry.report;
    if (entry.status === "rejected") throw new Error("already");
    try {
      if (entry.status === "pending" || entry.status === "failed")
        await review(entry.report.id, true, keys, "", user);
      else await registerAsAdmin(entry.report, keys, user);
      entry.status = "approved";
    } catch (error) {
      // The insert may have committed before approval or its response failed.
      const updated = (await refresh())?.reports.find((r) => r.id === entry.report.id);
      if (updated) entry.status = updated.status;
      if (entry.status !== "approved") throw error;
    }
    return entry.report;
  };
}

export function RestaurantIntake() {
  const { t, idx, lang, db, go, refresh, userLocation, locate } = useApp();
  const register = useIntakeRegistration();
  const [query, setQuery] = useState(""),
    [candidates, setCandidates] = useState(null),
    [excluded, setExcluded] = useState(0),
    [values, setValues] = useState({ ko: "", en: "", phone: "", address: "" }),
    [pick, setPick] = useState(null),
    [chosen, setChosen] = useState(null),
    [error, setError] = useState(""),
    [hint, setHint] = useState(""),
    [saveHint, setSaveHint] = useState(""),
    [duplicate, setDuplicate] = useState(null),
    [busy, setBusy] = useState("");
  const val = (key, value) => setValues((current) => ({ ...current, [key]: value }));
  const existingPlace = (ko, location) => db.restaurants.find((item) =>
    !item.hidden && norm(item.ko) === norm(ko) && distance(item, location) <= 50,
  );
  const outside = pick && !inCampus(pick.lat, pick.lng);

  async function search(e) {
    e.preventDefault();
    if (!query.trim() || busy) return;
    setBusy("search");
    setError("");
    setHint("");
    try {
      const res = await searchPlaces(query.trim());
      setCandidates(res.candidates || []);
      setExcluded(res.excluded || 0);
      if (!res.candidates?.length) {
        setHint(t("검색 결과가 없습니다. 지도에서 직접 위치를 지정해주세요.",
          "No results. Pick the location on the map."));
        manual();
      }
    } catch (e) {
      setCandidates([]);
      setHint(message(e, idx, t("식당 검색에 실패했습니다. 다시 시도해주세요.",
        "Restaurant search failed. Please try again.")));
      if (["notConfigured", "search_not_configured"].includes(e.message)) manual();
    } finally {
      setBusy("");
    }
  }
  function manual() {
    setChosen(null);
    setValues((o) => ({ ...o, ko: o.ko || query.trim() }));
  }
  function choose(c) {
    setValues({ ko: c.ko, en: "", phone: c.phone || "", address: c.address || "" });
    setPick({ lat: c.lat, lng: c.lng });
    setChosen(c);
    setDuplicate(null);
    setError("");
  }
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setError("");
    setSaveHint("");
    setDuplicate(null);
    const ko = values.ko.trim();
    if (!ko || !pick) return setError(t("식당 이름과 위치를 입력해주세요.", "Enter the restaurant name and location."));
    if (outside) return setError(t("학내 식당만 등록할 수 있습니다.", "Only campus restaurants can be added."));
    const near = existingPlace(ko, pick);
    if (near) {
      setDuplicate(near);
      return setError(t("이미 등록된 식당입니다.", "This restaurant is already registered."));
    }
    const changes = { ko, lat: pick.lat, lng: pick.lng };
    for (const k of ["en", "phone", "address"]) if (values[k].trim()) changes[k] = values[k].trim();
    setBusy("save");
    try {
      const { rid } = await register("restaurant", { type: "restaurant", title: ko, changes, method: "", memo: "" });
      const fresh = await refresh();
      if (!fresh?.restaurants.some((item) => item.id === rid)) {
        setSaveHint(t("식당 등록은 처리됐습니다. 목록을 다시 불러오려면 아래 버튼을 다시 눌러 주세요.",
          "The restaurant was added. Use the button below again to reload it."));
        return;
      }
      go({ page: "intake-menus", rid, registered: "1" }, true);
    } catch (e) {
      setError(message(e, idx, t("식당을 저장하지 못했습니다. 다시 시도해주세요.", "Could not save the restaurant. Please try again.")));
    } finally {
      setBusy("");
    }
  }
  const title = t("식당 등록", "Register restaurant");
  return (
    <main className="flowScreen intakeScreen">
      <FlowBar title={title} />
      <div className="flowBody">
        <h1 className="flowSrOnly">{title}</h1>
        <section className="intakeSearchSection">
          <p className="formHint">{t("식당 이름으로 검색하고, 지도의 위치와 식당 정보를 확인해 주세요.",
            "Search by restaurant name, then verify the location and details.")}</p>
          <form className="intakeSearch" onSubmit={search} role="search">
            <Search size={20} aria-hidden="true" />
            <input value={query} maxLength={60} disabled={Boolean(busy)} onChange={(e) => {
              setQuery(e.target.value);
              setCandidates(null);
              setExcluded(0);
              setHint("");
            }}
              aria-label={t("식당명 검색", "Search restaurant names")}
              placeholder={t("식당명 검색", "Search restaurant names")} />
            {query && <button type="button" aria-label={t("검색어 지우기", "Clear search")} disabled={Boolean(busy)}
              onClick={() => { setQuery(""); setCandidates(null); setExcluded(0); setHint(""); }}>
              <X size={18} aria-hidden="true" />
            </button>}
            <button disabled={Boolean(busy) || !query.trim()} aria-busy={busy === "search"}>
              {busy === "search" ? t("검색 중…", "Searching…") : t("검색", "Search")}
            </button>
          </form>
          <Notice text={hint} tone="hint" />
          {candidates?.length > 0 && (
            <ul className="intakeList" aria-label={t("검색 결과", "Search results")}>
              {candidates.map((candidate, index) => {
                const registered = existingPlace(candidate.ko, candidate);
                return (
                  <li key={index}>
                    <button type="button" className="intakeCandidate" disabled={Boolean(busy || registered)}
                      aria-pressed={candidate === chosen} onClick={() => choose(candidate)}>
                      <MapPin size={18} aria-hidden="true" />
                      <span><strong>{candidate.ko}</strong><small>{[candidate.address, candidate.category].filter(Boolean).join(" · ")}</small></span>
                      {registered && <small className="intakeRegistered">{t("등록됨", "Registered")}</small>}
                      {candidate === chosen && <Check size={18} aria-hidden="true" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {excluded > 0 && <small>{t(`학내 범위 밖 결과 ${excluded}건은 제외했습니다.`, `${excluded} off-campus results were hidden.`)}</small>}
          {!chosen && <button type="button" className="textbtn" disabled={Boolean(busy)}
            onClick={() => { manual(); document.getElementById("intake-map-title")?.scrollIntoView?.({ block: "start" }); }}>
            {t("지도에서 직접 지정", "Pick on the map instead")}
          </button>}
        </section>
        <form id="intake-restaurant-form" className="intakeForm" onSubmit={save}>
          <section className="intakeSection">
            <h2>{t("식당 정보", "Restaurant information")}</h2>
            <Label text={t("식당 이름 (한글) *", "Restaurant name in Korean *")}>
              <input value={values.ko} maxLength={100} disabled={Boolean(busy)}
                placeholder={t("예: 220동 식당", "e.g. Building 220 Cafeteria")} onChange={(e) => val("ko", e.target.value)} />
            </Label>
            <Label text={t("영문명", "English name")}>
              <input value={values.en} maxLength={100} disabled={Boolean(busy)} onChange={(e) => val("en", e.target.value)} />
            </Label>
            <Label text={t("주소 또는 건물", "Address or building")}>
              <input value={values.address} maxLength={500} disabled={Boolean(busy)}
                placeholder={t("예: 220동 1층", "e.g. Building 220, floor 1")} onChange={(e) => val("address", e.target.value)} />
            </Label>
            <Label text={t("전화번호", "Phone number")}>
              <input type="tel" value={values.phone} maxLength={100} disabled={Boolean(busy)} onChange={(e) => val("phone", e.target.value)} />
            </Label>
          </section>
          <section className="intakeSection" aria-labelledby="intake-map-title">
            <h2 id="intake-map-title">{t("지도 위치", "Map location")}</h2>
            <div className="formlabel">
              <p className="formHint">{t("지도를 눌러 학내 위치를 지정하거나 조정해 주세요.", "Tap the map to set or adjust the campus location.")}</p>
              <CampusMap lang={lang} pick={pick} onPick={(point) => { if (!busy) setPick(point); }}
                userLocation={userLocation} onLocate={locate} naverKey={naverKey} />
              {outside ? <Notice text={t("관악캠퍼스 안으로 핀을 옮겨 주세요.", "Move the pin inside Gwanak Campus.")} />
                : <p className="intakeLocationStatus" role="status">
                  <MapPin size={14} aria-hidden="true" />
                  {pick ? t("위치를 정했어요. 다시 누르면 핀이 옮겨져요.", "Location selected. Tap again to move the pin.")
                    : t("아직 위치를 정하지 않았어요.", "No location selected.")}
                </p>}
            </div>
          </section>
        </form>
      </div>
      <ActionFooter className="intakeFooter intakeFooterSingle">
        <Notice text={error} />
        <Notice text={saveHint} tone="hint" />
        {duplicate && (
          <SecondaryButton type="button" onClick={() => go({ page: "restaurant", id: duplicate.id })}>
            {t("기존 식당 보기", "View existing restaurant")}
          </SecondaryButton>
        )}
        <PrimaryButton type="submit" form="intake-restaurant-form" disabled={Boolean(busy)} aria-busy={busy === "save"}>
          <Check size={16} aria-hidden="true" />
          {busy === "save" ? t("저장 중…", "Saving…") : t("등록하고 메뉴 추가", "Add and continue to menus")}
        </PrimaryButton>
      </ActionFooter>
    </main>
  );
}

export function MenuIntake() {
  const { t, idx, db, user, route, go, refresh } = useApp();
  const register = useIntakeRegistration();
  const usingPhotos = route.input === "photo";
  const title = t("메뉴 일괄 등록", "Add menus in bulk");
  const r = db.restaurants.find((x) => x.id === route.rid && !x.hidden);
  const [files, setFiles] = useState([]),
    [rows, setRows] = useState([]),
    [marks, setMarks] = useState([]),
    [error, setError] = useState(""),
    [hint, setHint] = useState(""),
    [busy, setBusy] = useState(""),
    [done, setDone] = useState(null);
  if (!r) return <MissingRestaurant title={title} />;
  const existing = new Set(db.menus.filter((m) => !m.hidden && m.rid === r.id).map((m) => norm(m.ko)));
  const seen = new Set(existing);
  const editable = rows.map((row) => {
    const key = norm(row.ko);
    const duplicate = !row.saved && key && (existing.has(key) ? "registered" : seen.has(key) ? "repeat" : "");
    if (key) seen.add(key);
    return { ...row, duplicate };
  });
  const setRow = (id, patch) => setRows((rs) => rs.map((row) =>
    row.id === id ? { ...row, ...patch, error: "" } : row,
  ));
  const selected = editable.filter((row) => !row.saved && row.on && row.ko.trim() && !row.duplicate);
  const savedCount = rows.filter((row) => row.saved).length;
  const failedCount = rows.filter((row) => row.error).length;

  async function extract() {
    if (busy || !files.length) return;
    setBusy("extract");
    setError("");
    setHint("");
    try {
      const res = await extractMenus(files);
      if (!res.menus?.length) setHint(t("메뉴를 찾지 못했습니다. 다른 사진을 올리거나 직접 입력해주세요.", "No menus found. Try another photo or add rows manually."));
      setRows((old) => [
        ...old,
        ...(res.menus || []).filter((m) => !old.some((o) => norm(o.ko) === norm(m.ko)))
          .map(createMenuRow),
      ]);
      setMarks(res.marks || []);
    } catch (e) {
      setError(message(e, idx, t("메뉴 추출에 실패했습니다. 다시 시도해주세요.", "Menu extraction failed. Please try again.")));
    } finally {
      setBusy("");
    }
  }
  async function save(batch) {
    if (busy || !batch.length) return;
    setBusy("save");
    setError("");
    const saved = new Set();
    const failed = new Map();
    try {
      for (const row of batch) {
        const changes = { ko: row.ko.trim(), ...(row.en.trim() ? { en: row.en.trim() } : {}) };
        try {
          await register(row.id, {
            type: "menu", rid: r.id, title: r.ko + " · " + changes.ko, changes, method: "", memo: "",
          });
          saved.add(row.id);
        } catch (e) {
          failed.set(row.id, message(e, idx, t("저장하지 못했습니다. 다시 시도해 주세요.", "Could not save. Please try again.")));
        }
      }
      const fresh = await refresh();
      if (marks.length) pendingMarks.set(markKey(user, r), marks);
      setRows((current) => current.map((row) => {
        if (saved.has(row.id)) return { ...row, saved: true, error: "", on: false };
        return failed.has(row.id) ? { ...row, error: failed.get(row.id) } : row;
      }));
      setDone({ needsRefresh: !fresh });
    } finally {
      setBusy("");
    }
  }
  const intoIngredients = async () => {
    if (busy) return;
    if (done?.needsRefresh) {
      setBusy("refresh");
      const fresh = await refresh();
      setBusy("");
      if (!fresh) return;
    }
    if (marks.length) pendingMarks.set(markKey(user, r), marks);
    go({ page: "intake-ingredients", rid: r.id });
  };
  return (
    <main className="flowScreen intakeScreen">
      <FlowBar title={title} />
      <div className="flowBody">
      <IntakeHeading restaurant={r}
          detail={t(`등록된 메뉴 ${existing.size}개`, `Registered menu items: ${existing.size}`)} />
        {route.registered === "1" && <div className="intakeRegistrationNotice">
          <Notice tone="hint" text={t("식당을 등록했습니다.", "Restaurant added.")} />
        </div>}
        <section className="intakeSection">
          <div className="intakeSectionHead">
            <h2>{t("등록할 메뉴", "Menu items to register")}</h2>
            <small aria-live="polite">{t(`${rows.length}개`, String(rows.length))}</small>
          </div>
          <ul className="intakeMenus">
            {editable.map((row, i) => (
              <li className={`intakeMenuRow ${row.duplicate ? "isDup" : ""}`} key={row.id}>
                <input type="checkbox" checked={row.on && !row.duplicate} disabled={Boolean(busy || row.saved || row.duplicate)}
                  aria-label={t(`메뉴 ${i + 1} 선택`, `Select menu ${i + 1}`)}
                  onChange={(e) => setRow(row.id, { on: e.target.checked })} />
                <div className="intakeMenuFields">
                  <input value={row.ko} maxLength={100} disabled={Boolean(busy || row.saved)}
                    aria-label={t(`메뉴 ${i + 1} 한글명`, `Menu ${i + 1} Korean name`)}
                    placeholder={t("메뉴명 (한글)", "Menu name (Korean)")}
                    onChange={(e) => setRow(row.id, { ko: e.target.value })} />
                  <input value={row.en} maxLength={100} disabled={Boolean(busy || row.saved)}
                    aria-label={t(`메뉴 ${i + 1} 영문명`, `Menu ${i + 1} English name`)}
                    placeholder={t("영문명", "English name")} onChange={(e) => setRow(row.id, { en: e.target.value })} />
                  {row.duplicate && <small>{row.duplicate === "registered"
                    ? t("이미 등록됨", "Already added") : t("위에 같은 메뉴가 있어요.", "Duplicate of a row above.")}</small>}
                  {row.saved && <span className="intakeSaved">{t("저장 완료", "Saved")}</span>}
                  {row.error && (
                    <>
                      <p className="cellError" role="alert">{row.error}</p>
                      <button type="button" className="intakeRetry textbtn" disabled={Boolean(busy || row.duplicate)}
                        onClick={() => save([row])}>{t("이 행 다시 저장", "Retry this row")}</button>
                    </>
                  )}
                </div>
                <button type="button" className="iconbtn" aria-label={t(`메뉴 ${i + 1} 행 삭제`, `Remove menu ${i + 1}`)}
                  disabled={Boolean(busy || row.saved)} onClick={() => setRows((rs) => rs.filter((item) => item.id !== row.id))}>
                  <X size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {!rows.length && <Notice tone="hint" text={t("행을 추가해 메뉴 이름을 입력해 주세요.", "Add a row and enter a menu name.")} />}
          <SecondaryButton type="button" className="full intakeAddRow" disabled={Boolean(busy)}
            onClick={() => setRows((rs) => [...rs, createMenuRow()])}>
            <Plus size={18} aria-hidden="true" />{t("행 추가", "Add row")}
          </SecondaryButton>
          {marks.length > 0 && (
            <div className="intakeMarks">
              <strong>{t("사진에 인쇄된 원산지·알레르기 표시", "Printed origin and allergen labels")}</strong>
              {marks.map((m, i) => (
                <small key={i}>{ingredients[m.ingredient][idx]} · {m.text}{m.menus.length ? " → " + m.menus.join(", ") : ""}</small>
              ))}
              <small>{t("식재료 입력 화면에서 '포함' 제안으로 표시됩니다.", "These appear as 'Contains' suggestions in the ingredient grid.")}</small>
            </div>
          )}
        </section>
        {usingPhotos && <section className="intakeSection intakePhotoSection">
          <h2>{t("메뉴판 사진에서 읽기", "Read menu board photos")}</h2>
          <p className="formHint">{t("사진에서 읽은 메뉴명을 등록 목록에 채웁니다.", "Read printed menu names and add them to the registration list.")}</p>
          <label className="reportPhotoPicker intakePhotoPicker">
            <ImagePlus size={20} aria-hidden="true" />
            <span>{t("키오스크·메뉴판 사진 (최대 5장)", "Kiosk or menu board photos (up to 5)")}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={Boolean(busy)}
              onChange={(e) => {
                const photos = [...e.target.files];
                e.target.value = "";
                if (!photos.length) return;
                if (photos.length > 5) {
                  setError(t("사진은 한 번에 최대 5장까지 선택해 주세요.", "Choose up to five photos per request."));
                  return;
                }
                setFiles(photos);
                setError("");
                setHint("");
              }} />
          </label>
          <div className="intakePhotoActions">
            <small aria-live="polite">{files.length > 0 && t(`사진 ${files.length}장 선택됨`, `${files.length} photos selected`)}</small>
            <SecondaryButton disabled={Boolean(busy) || !files.length} onClick={extract} aria-busy={busy === "extract"}>
              {busy === "extract" ? t("읽는 중…", "Reading…") : t("메뉴 읽기", "Read menus")}
            </SecondaryButton>
          </div>
          <Notice text={hint} tone="hint" />
          <Notice text={error} />
        </section>}
      </div>
      <ActionFooter className="intakeFooter">
        {done && <Notice tone="hint" text={
          t(`저장 완료 ${savedCount}개`, `Saved: ${savedCount}`) +
          (failedCount ? t(` · 실패 ${failedCount}개`, ` · Failed: ${failedCount}`) : "")} />}
        {done?.needsRefresh && <Notice text={t("목록 조회에 실패했습니다. 식재료 입력을 열면 다시 확인합니다.",
          "Could not reload the menus. Opening ingredient entry checks again.")} />}
        <SecondaryButton disabled={Boolean(busy)} onClick={intoIngredients}>
          {t("식재료 입력하기", "Enter ingredients")}
        </SecondaryButton>
        <PrimaryButton disabled={Boolean(busy) || !selected.length} onClick={() => save(selected)} aria-busy={busy === "save"}>
          {busy === "save" ? t("저장 중…", "Saving…") : t(`선택한 메뉴 ${selected.length}개 등록`, `Add ${selected.length} selected`)}
        </PrimaryButton>
      </ActionFooter>
    </main>
  );
}

export function IngredientIntake() {
  const { t, idx, lang, db, user, route, go, refresh } = useApp();
  const register = useIntakeRegistration();
  const title = t("식재료 일괄 입력", "Enter ingredients in bulk");
  const r = db.restaurants.find((x) => x.id === route.rid && !x.hidden);
  const [grid, setGrid] = useState({});
  const [marks, setMarks] = useState(() => (r && pendingMarks.get(markKey(user, r))) || []);
  const [errors, setErrors] = useState({});
  const [savedRows, setSavedRows] = useState(new Set());
  const [attemptedSave, setAttemptedSave] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!r) return <MissingRestaurant title={title} />;
  const shared = marks.filter((m) => !m.menus.length);
  const menus = db.menus.filter((m) => !m.hidden && m.rid === r.id).sort((a, b) => a.ko.localeCompare(b.ko, "ko"));
  const rows = menus.map((menu) => {
    const draft = grid[menu.id] || {};
    const original = Object.fromEntries(fields.map((field) => [field, menu.ingredients?.[field] || "unknown"]));
    const hints = Object.fromEntries(marks
      .filter((mark) => original[mark.ingredient] === "unknown" && mark.menus.some((n) => norm(n) === norm(menu.ko)))
      .map((mark) => [mark.ingredient, mark.text]));
    const values = Object.fromEntries(fields.map((field) => [
      field, draft.values?.[field] ?? (hints[field] ? "yes" : original[field]),
    ]));
    return {
      menu, values, original, hints, method: draft.method ?? (Object.keys(hints).length ? "label" : ""),
      memo: draft.memo || "", changed: fields.filter((field) => values[field] !== original[field]),
    };
  });
  const dirty = rows.filter((row) => row.changed.length);
  function update(id, patch) {
    setGrid((old) => ({ ...old, [id]: { ...old[id], ...patch } }));
    if (errors[id]) setErrors((old) => {
      const next = { ...old };
      delete next[id];
      return next;
    });
    if (patch.values && savedRows.has(id))
      setSavedRows((old) => new Set([...old].filter((saved) => saved !== id)));
  }

  async function save(batch) {
    if (busy || !batch.length) return;
    const next = { ...errors };
    for (const { menu } of batch) delete next[menu.id];
    const missing = Object.fromEntries(batch.filter((row) => !row.method)
      .map(({ menu }) => [menu.id, t("확인 방법을 선택해주세요.", "Choose a verification method.")]));
    if (Object.keys(missing).length) {
      setErrors({ ...next, ...missing });
      document.getElementById(`intake-method-${Object.keys(missing)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    setAttemptedSave(true);
    const approvals = new Map();
    try {
      for (const row of batch) {
        const m = row.menu;
        try {
          const report = await register(m.id, {
            type: "edit", rid: r.id, mid: m.id, title: r.ko + " · " + m.ko,
            changes: Object.fromEntries(row.changed.map((key) => [key, row.values[key]])),
            method: row.method, memo: row.memo.trim(),
          });
          approvals.set(m.id, report.id);
        } catch (e) {
          next[m.id] = message(e, idx, t("저장하지 못했습니다. 다시 시도해주세요.", "Could not save. Please try again."));
        }
      }
      const fresh = await refresh();
      const saved = new Set();
      const confirmed = new Map();
      for (const row of batch) {
        if (!approvals.has(row.menu.id)) continue;
        const record = fresh?.reports.find((report) => report.id === approvals.get(row.menu.id));
        if (!record || !Array.isArray(record.approved_keys)) {
          next[row.menu.id] = t("저장 결과를 확인하지 못했습니다. 다시 확인해 주세요.", "Could not verify saved changes. Check again.");
          continue;
        }
        const applied = row.changed.filter((key) => record.approved_keys.includes(key));
        confirmed.set(row.menu.id, applied);
        if (applied.length === row.changed.length) saved.add(row.menu.id);
        else next[row.menu.id] = t(`일부 항목만 반영됐습니다 (${applied.length}/${row.changed.length}).`,
          `Only some changes were applied (${applied.length}/${row.changed.length}).`);
      }
      setGrid((old) => Object.fromEntries(Object.entries(old).map(([id, draft]) => [
        id, { ...draft, values: Object.fromEntries(Object.entries(draft.values || {})
          .filter(([field]) => !confirmed.get(id)?.includes(field))) },
      ])));
      const savedByName = new Map(batch.map(({ menu }) => [norm(menu.ko), confirmed.get(menu.id) || []]));
      const remainingMarks = marks.flatMap((mark) => {
        if (!mark.menus.length) return [mark];
        const menus = mark.menus.filter((menu) => !savedByName.get(norm(menu))?.includes(mark.ingredient));
        return menus.length ? [{ ...mark, menus }] : [];
      });
      setMarks(remainingMarks);
      setErrors(next);
      setSavedRows((old) => new Set([...old, ...saved]));
      if (remainingMarks.length) pendingMarks.set(markKey(user, r), remainingMarks);
      else pendingMarks.delete(markKey(user, r));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="flowScreen intakeScreen intakeWide">
      <FlowBar title={title} />
      <div className="flowBody">
        <IntakeHeading restaurant={r} detail={t(
          "확인한 식재료만 입력해 주세요. 표를 가로로 밀면 나머지 항목을 볼 수 있습니다.",
          "Enter verified ingredients only. Scroll across for more columns.")} />
        <section className="intakeGridSection">
          {marks.some((mark) => mark.menus.length > 0) && (
            <p className="intakeGridHint formHint">{t("점선 테두리는 사진에서 읽은 ‘포함’ 제안이에요.",
              "Dashed outlines mark ‘Contains’ suggestions from the photo.")}</p>
          )}
          {shared.length > 0 && (
            <div className="intakeMarks">
              <strong>{t("매장 전체 표시 (특정 메뉴 미지정)", "Store-wide labels (no menu named)")}</strong>
              {shared.map((m, i) => <small key={i}>{ingredients[m.ingredient][idx]} · {m.text}</small>)}
            </div>
          )}
          {menus.length ? <div className="intakeGridWrap" tabIndex={0} role="region"
            aria-label={t("메뉴별 식재료 입력 표", "Ingredient entry table by menu")}>
            <table className="intakeGrid" aria-label={t("메뉴별 식재료", "Ingredients by menu")}>
              <thead>
                <tr>
                  <th scope="col">{t("메뉴", "Menu")}</th>
                  {fields.map((f) => <th key={f} scope="col">{ingredients[f][idx]}</th>)}
                  <th scope="col">{t("확인 방법", "Method")}</th>
                  <th scope="col">{t("근거·출처", "Source")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const m = row.menu;
                  const diff = row.changed;
                  return (
                    <tr key={m.id} className={diff.length ? "isDirty" : ""}>
                      <th scope="row">
                        {name(m, lang)}
                        {diff.length > 0 && <small className="intakeDiff">{t(`${diff.length}개 변경`, `${diff.length} changed`)}</small>}
                        {!diff.length && savedRows.has(m.id) && <small className="intakeSaved">{t("저장 완료", "Saved")}</small>}
                        {errors[m.id] && <small className="cellError" id={`intake-error-${m.id}`} role="alert">{errors[m.id]}</small>}
                        {errors[m.id] && diff.length > 0 && (
                          <button type="button" className="intakeRetry textbtn" disabled={busy}
                            onClick={() => save([row])}>{t("이 행 다시 저장", "Retry this row")}</button>
                        )}
                      </th>
                      {fields.map((f) => (
                        <td key={f}>
                          <SelectField wrapperClassName="intakeIngredientSelect" value={row.values[f]}
                            className={"cell " + row.values[f] + (row.hints[f] && !grid[m.id]?.values?.[f] ? " hinted" : "") + (diff.includes(f) ? " changed" : "")}
                            title={row.hints[f] || ""}
                            aria-label={ingredients[f][idx]}
                            disabled={busy} onChange={(event) => update(m.id, {
                              values: { ...grid[m.id]?.values, [f]: event.target.value },
                            })}>
                            {ingredientOptions.map((value) => <option value={value} key={value}>{states[value][idx]}</option>)}
                          </SelectField>
                        </td>
                      ))}
                      <td>
                        <SelectField value={row.method} id={`intake-method-${m.id}`} disabled={busy}
                          aria-label={t(`${name(m, lang)} 확인 방법`, `Method for ${name(m, lang)}`)}
                          aria-describedby={errors[m.id] ? `intake-error-${m.id}` : undefined}
                          aria-invalid={diff.length > 0 && !row.method && errors[m.id] ? true : undefined}
                          onChange={(e) => update(m.id, { method: e.target.value })}>
                          <option value="">{t("선택", "Select")}</option>
                          {Object.entries(methods).map(([k, v]) => <option key={k} value={k}>{v[idx]}</option>)}
                        </SelectField>
                      </td>
                      <td>
                        <input value={row.memo} maxLength={500} disabled={busy}
                          aria-label={t(`${name(m, lang)} 근거·출처`, `Source for ${name(m, lang)}`)}
                          placeholder={t("링크·메모", "Link or note")}
                          onChange={(e) => update(m.id, { memo: e.target.value })} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div> : <p className="intakeGridHint intakeNotice">{t("등록된 메뉴가 없습니다.", "No menus have been registered.")}</p>}
        </section>
      </div>
      <ActionFooter className="intakeFooter">
          {(attemptedSave || Object.keys(errors).length > 0) && <Notice tone="hint" text={
            t(`저장 완료 ${savedRows.size}개`, `Saved: ${savedRows.size}`) +
            (Object.keys(errors).length ? t(` · 확인 필요 ${Object.keys(errors).length}개`, ` · Needs attention: ${Object.keys(errors).length}`) : "")} />}
          {savedRows.size > 0 && <SecondaryButton disabled={busy} onClick={() => go({ page: "restaurant", id: r.id })}>
            {t("식당 상세 보기", "View restaurant")}
          </SecondaryButton>}
          <PrimaryButton className={savedRows.size ? "" : "intakeFullAction"} disabled={busy || !dirty.length} onClick={() => save(dirty)}>
            {busy ? t("저장 중…", "Saving…") : t(`변경한 메뉴 ${dirty.length}개 저장`, `Save ${dirty.length} changed menus`)}
          </PrimaryButton>
      </ActionFooter>
    </main>
  );
}
