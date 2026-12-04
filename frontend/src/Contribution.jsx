import React, { useEffect, useRef, useState } from "react";
import { CircleCheck, ImagePlus, Info, MapPin, X } from "lucide-react";
import { fields, ingredients, name, methods, types, states, statuses, distance, norm } from "./domain";
import MeatInput, { meatKinds } from "./MeatInput";
import CampusMap, { inCampus } from "./CampusMap";
import { FieldError, FlowBar, Label, SelectField, useApp, message, PrimaryButton, SecondaryButton, ActionFooter } from "./common";
import { searchPlaces, submitReport, uploadPhoto, naverKey } from "./store";

function ReportSection({ title, qualifier, children }) {
  return (
    <section className="reportSection">
      <h2 className="reportSectionTitle">
        {title}{qualifier && <span>{qualifier}</span>}
      </h2>
      {children}
    </section>
  );
}

function IngredientChoice({ field, value, original, onChange }) {
  const { idx, t } = useApp();
  return (
    <div className="reportIngredient" role="group" aria-labelledby={`ingredient-${field}-label`}>
      <span id={`ingredient-${field}-label`}>
        {ingredients[field][idx]}
        {original && original !== value && <small>
          {t("기존 정보", "Previous value")} · {states[original][idx]}
        </small>}
      </span>
      <div>
        {["yes", "no", "unknown"].map((state) => (
          <label key={state}>
            <input type="radio" name={`ingredient-${field}`} value={state}
              checked={value === state} onChange={() => onChange(field, state)} />
            <span>{states[state][idx]}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
function ReportPhoto({ file, onChange, error }) {
  const { t } = useApp();
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type) || !URL.createObjectURL) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <div className="reportPhoto">
      <div className="reportPhotoTiles">
        {file && (
          <div className="reportPhotoSelected" title={file.name}>
            {preview ? <img src={preview} alt={t("첨부한 메뉴 사진", "Attached menu photo")} /> : <span>{file.name}</span>}
            <button type="button" aria-label={t("사진 지우기", "Remove photo")} onClick={() => onChange(null)}>
              <X size={14} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </div>
        )}
        {!file && <label className="reportPhotoPicker">
          <ImagePlus size={21} aria-hidden="true" />
          <span>{t("사진", "Photos")} 0/1</span>
          <input type="file" accept="image/png,image/jpeg,image/webp"
            aria-label={t("사진 추가", "Add a photo")}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "report-photo-error" : undefined}
            onChange={(event) => {
              if (event.target.files[0]) onChange(event.target.files[0]);
              event.target.value = "";
            }} />
        </label>}
      </div>
      {error && <FieldError id="report-photo-error">{error}</FieldError>}
    </div>
  );
}
function ReportLocationSearch({ onSelect }) {
  const { t } = useApp();
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState("idle");
  const [candidates, setCandidates] = useState([]);
  const searching = phase === "loading";
  async function search() {
    const text = query.trim();
    if (!text || searching) return;
    setPhase("loading");
    setCandidates([]);
    try {
      const result = await searchPlaces(text);
      setCandidates(result.candidates);
      setPhase(result.candidates.length ? "results" : "empty");
    } catch {
      setPhase("error");
    }
  }
  return (
    <div className="reportLocationSearch">
      <div className="reportLocationQuery">
        <Label text={t("위치 검색", "Search for a location")}>
          <input type="search" value={query} maxLength={60} readOnly={searching}
            placeholder={t("식당명, 건물명 또는 주소", "Restaurant, building, or address")}
            onChange={(event) => {
              setQuery(event.target.value);
              setCandidates([]);
              setPhase("idle");
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing || event.keyCode === 229) return;
              event.preventDefault();
              void search();
            }} />
        </Label>
        <SecondaryButton type="button" onClick={search} disabled={searching || !query.trim()}>
          {t("위치 찾기", "Find location")}
        </SecondaryButton>
      </div>
      {searching && <p className="reportHint" role="status">{t("위치를 찾는 중이에요.", "Searching for locations.")}</p>}
      {phase === "error" && <FieldError>{t(
        "위치를 검색하지 못했어요. 다시 시도하거나 지도에서 직접 지정해 주세요.",
        "Location search failed. Try again or choose a point on the map.",
      )}</FieldError>}
      {phase === "empty" && <p className="reportHint" role="status">{t(
        "학내 검색 결과가 없어요. 다른 검색어를 입력하거나 지도에서 직접 지정해 주세요.",
        "No campus locations found. Try another search or choose a point on the map.",
      )}</p>}
      {phase === "results" && (
        <>
          <p className="reportHint" role="status">{t(
            `위치 ${candidates.length}곳을 찾았어요. 지도에 표시할 위치를 선택해 주세요.`,
            `Found ${candidates.length} locations. Select one to pin it on the map.`,
          )}</p>
          <ul className="reportLocationResults" aria-label={t("위치 검색 결과", "Location search results")}>
            {candidates.map((candidate, index) => (
              <li key={index}>
                <button type="button" onClick={() => onSelect(candidate)}>
                  <strong>{candidate.ko}</strong>
                  {candidate.address && <span>{candidate.address}</span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
export function ReportForm({ onSubmitted }) {
  const {
      idx,
      t,
      lang,
      db,
      user,
      route,
      go,
      refresh,
      userLocation,
      locate,
    } = useApp(),
    { type, rid, mid } = route;
  const r = db.restaurants.find((x) => x.id === rid && !x.hidden),
    m = db.menus.find((x) => x.id === mid && x.rid === rid && !x.hidden),
    edit = type === "edit",
    newMenu = type === "menu",
    newR = type === "restaurant",
    withFields = edit || newMenu,
    isNotice = type === "close" || type === "end";
  const [values, setValues] = useState(() => ({
      ko: "",
      en: edit ? m?.en || "" : "",
      phone: "",
      address: "",
      ...Object.fromEntries(
        fields.map((f) => [
          f,
          edit ? m?.ingredients?.[f] || "unknown" : "unknown",
        ]),
      ),
    })),
    [pick, setPick] = useState(null),
    [focusPoint, setFocusPoint] = useState(null),
    [method, setMethod] = useState(""),
    [memo, setMemo] = useState(""),
    [file, setFile] = useState(null),
    [error, setError] = useState(null),
    [duplicate, setDuplicate] = useState(null),
    [busy, setBusy] = useState(false);
  const nameInput = useRef(null);
  const methodInput = useRef(null);
  const locationInput = useRef(null);
  const suggestedAddress = useRef("");
  const submitError = useRef(null);
  const submission = useRef(null);
  const uploaded = useRef(null);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  useEffect(() => {
    if (error?.field === "name") nameInput.current?.focus();
    if (error?.field === "method") methodInput.current?.focus();
    if (error?.field === "location") locationInput.current?.focus();
    if (error && !error.field) submitError.current?.focus();
  }, [error]);
  if (!types[type] || (!newR && !r) || ((edit || type === "end") && !m))
    return (
      <main className="flowScreen contributionScreen">
        <FlowBar title={t("제보", "Report")} />
        <p className="flowContent">
          {t(
            "해당 정보를 찾을 수 없습니다.",
            "The requested item is unavailable.",
          )}
        </p>
      </main>
    );
  const val = (key, value) => setValues((old) => ({
    ...old,
    [key]: value,
    ...(meatKinds.includes(key) ? { unidentifiedMeat: false } : {}),
  }));
  function setUnidentifiedMeat(checked) {
    setValues((old) => ({
      ...old,
      ...Object.fromEntries(meatKinds.map((key) => [key, "unknown"])),
      unidentifiedMeat: checked,
    }));
  }
  function chooseLocation(point, address = "") {
    const previous = suggestedAddress.current;
    suggestedAddress.current = address;
    setPick(point);
    setValues((old) => !old.address.trim() || old.address === previous
      ? { ...old, address }
      : old);
    if (locationError || duplicate) setError(null);
    setDuplicate(null);
  }
  const changes = {};
  if (newMenu || newR) changes.ko = values.ko.trim();
  if (edit ? values.en.trim() !== (m?.en || "") : values.en.trim())
    changes.en = values.en.trim();
  if (newR) {
    if (values.phone.trim()) changes.phone = values.phone.trim();
    if (values.address.trim()) changes.address = values.address.trim();
    if (pick) Object.assign(changes, pick);
  }
  if (withFields)
    for (const k of fields) {
      const old = edit ? m?.ingredients?.[k] || "unknown" : "unknown";
      if (values[k] !== old) changes[k] = values[k];
    }
  const methodRequired = edit || Boolean(values.unidentifiedMeat) || fields.some((key) => key in changes);
  const outside = pick && !inCampus(pick.lat, pick.lng);
  const alreadyPending = isNotice && db.reports.some((report) =>
    report.uid === user.id && report.type === type && report.status === "pending" &&
      (type === "close" ? report.rid === rid : report.mid === mid),
  );
  async function submit(e) {
    e.preventDefault();
    if (busy || alreadyPending) return;
    setError(null);
    setDuplicate(null);
    setBusy(true);
    try {
      if (newR && (!changes.ko || !pick)) throw new Error("requiredLocation");
      if (newR && outside) throw new Error("outside");
      if (newMenu && !changes.ko) throw new Error("requiredName");
      if (methodRequired && !method) throw new Error("method");
      const dupe = newMenu
        ? db.menus.find(
            (x) =>
              !x.hidden && x.rid === rid && norm(x.ko) === norm(changes.ko),
          )
        : newR
          ? db.restaurants.find(
              (x) =>
                !x.hidden &&
                norm(x.ko) === norm(changes.ko) &&
                distance(x, pick) <= 50,
            )
          : null;
      if (dupe) {
        setDuplicate(dupe);
        throw new Error(newMenu ? "duplicateMenu" : "duplicateRestaurant");
      }
      let image = "";
      if (file) {
        try {
          if (uploaded.current?.file !== file)
            uploaded.current = { file, path: await uploadPhoto(file, user) };
          image = uploaded.current.path;
        } catch (e) {
          throw new Error(
            e.message === "photoType" ? "photoType" : "photoFail",
          );
        }
      }
      if (image && (newMenu || newR)) changes.photo = image;
      if (!submission.current) {
        submission.current = {
          id: crypto.randomUUID(),
          rid: newR ? crypto.randomUUID() : rid,
          mid: newMenu ? crypto.randomUUID() : mid || null,
        };
      }
      const report = {
        ...submission.current,
        type,
        title: [r?.ko, newR || newMenu ? changes.ko : m?.ko]
          .filter(Boolean)
          .join(" · "),
        changes,
        method,
        memo: newMenu && values.unidentifiedMeat
          ? [t("고기 포함 · 종류 모름", "Meat present · type unknown"), memo.trim()]
              .filter(Boolean)
              .join("\n")
          : memo.trim(),
        photo: image,
      };
      let received = { ...report, uid: user.id, status: "pending" };
      try {
        await submitReport(report, user);
      } catch (e) {
        // A lost response can follow a successful insert. Confirm the submission ID before retrying.
        const confirmed = (await refresh())?.reports.find((row) => row.id === report.id && row.uid === user.id);
        if (!confirmed) throw e;
        received = confirmed;
      }
      if (alive.current) onSubmitted(received);
    } catch (e) {
      if (!alive.current) return;
      const code = e?.message;
      const field = code === "requiredName" || (code === "requiredLocation" && !changes.ko) ? "name"
        : code === "requiredLocation" || code === "outside" ? "location"
        : code === "method" ? "method" : ["photoType", "photoFail"].includes(code) ? "photo" : "";
      setError({
        code,
        field,
        text: message(
          e,
          idx,
          t(
            "제보를 제출하지 못했습니다. 다시 시도해주세요.",
            "Could not submit the report. Please try again.",
          ),
        ),
      });
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  const nameError = error?.field === "name" && error.text;
  const methodError = error?.field === "method" && error.text;
  const locationError = error?.field === "location" && error.text;
  const photoError = error?.field === "photo" && error.text;
  const title = newMenu ? t("메뉴 추가", "Add menu item")
    : newR ? t("식당 추가", "Add restaurant")
    : edit ? t("메뉴 정보 수정", "Menu information correction") : types[type][idx];
  const targetName = name(m || r, lang);
  const description = type === "close"
    ? t("이 식당이 더 이상 영업하지 않나요? 운영진이 확인한 뒤 공개 목록에서 숨겨요.",
      "Has this restaurant closed? An operator will review the report before hiding it.")
    : type === "end"
      ? t("이 메뉴를 더 이상 팔지 않나요? 운영진이 확인한 뒤 공개 목록에서 숨겨요.",
        "Is this menu item no longer served? An operator will review the report before hiding it.")
      : newR ? t("지도에 없는 식당을 알려 주세요. 운영진이 확인한 뒤 공개돼요.",
        "Tell us about a restaurant missing from the map. An operator will review your report.")
      : newMenu ? t("추가할 메뉴의 정보를 입력합니다.", "Enter the information for the menu item you want to add.")
      : t("지금 공개된 정보를 불러왔어요. 달라진 항목만 바꿔 주세요.",
        "The public information is loaded. Edit only what has changed.");
  return (
    <main className="flowScreen contributionScreen">
      <FlowBar title={title} />
      <form className="formCard reportForm contributionForm" onSubmit={submit}>
        <div className="flowBody contributionBody">
          <div className={"reportIntro" + (isNotice ? " reportNoticeIntro" : "")}>
            {m && <p className="reportParent">{name(r, lang)}</p>}
            <h1 className={targetName ? undefined : "flowSrOnly"}>{targetName || title}</h1>
            {type === "close" && r.address && <p className="reportParent">{idx ? r.addressEn || r.address : r.address}</p>}
            <p>{description}</p>
          </div>
          {(newMenu || newR || edit) && (
            <ReportSection title={newR ? t("식당 이름", "Restaurant name") : t("메뉴 이름", "Menu item name")}>
              {(newMenu || newR) && (
                <Label error={nameError} errorId="report-name-error"
                  text={t("한글 이름 (필수)", "Korean name (required)")}>
                  <input ref={nameInput} value={values.ko} maxLength={100}
                    placeholder={newR ? t("예: 220동 식당", "e.g. 220-dong Cafeteria")
                      : t("예: 김치 볶음밥", "e.g. 김치 볶음밥")}
                    aria-required="true" aria-invalid={nameError ? true : undefined}
                    aria-describedby={nameError ? "report-name-error" : undefined}
                    onChange={(event) => {
                      val("ko", event.target.value);
                      if (nameError && event.target.value.trim()) setError(null);
                    }} />
                </Label>
              )}
              {withFields && (
                <Label text={t("영문 이름 (선택)", "English name (optional)")}>
                  <input value={values.en} maxLength={100} autoCapitalize="words"
                    placeholder={t("예: Kimchi Fried Rice", "e.g. Kimchi Fried Rice")}
                    onChange={(event) => val("en", event.target.value)}
                    aria-describedby={edit && "en" in changes ? "report-original-en" : undefined} />
                </Label>
              )}
              {edit && "en" in changes && (
                <p className="reportHint" id="report-original-en">
                  {t("기존 정보", "Previous value")} · {m.en || t("없음", "None")}
                </p>
              )}
              {newMenu && duplicate && (
                <div className="reportDuplicate" role="status">
                  <span>{error?.text}</span>
                  <button type="button" className="textbtn"
                    onClick={() => go({ page: "form", type: "edit", rid, mid: duplicate.id })}>
                    {t("기존 메뉴 정보 수정", "Edit the existing menu item")}
                  </button>
                </div>
              )}
            </ReportSection>
          )}
          {newR && (
            <>
              <ReportSection title={t("지도 위치", "Map location")}>
                <div className="reportLocation" role="group" tabIndex={-1} ref={locationInput}
                  aria-label={t("학내 위치 (필수)", "Campus location (required)")}
                  aria-describedby={locationError || outside ? "report-location-error" : "report-location-status"}>
                  <ReportLocationSearch onSelect={({ lat, lng, address }) => {
                    const point = { lat, lng };
                    chooseLocation(point, address);
                    setFocusPoint(point);
                  }} />
                  <p className="reportHint">{t("지도에서 직접 위치를 지정하거나 핀을 옮길 수 있어요.",
                    "Tap the map to choose a location or move the pin.")}</p>
                  <CampusMap restaurants={[]} lang={lang} onSelect={() => {}} pick={pick}
                    onPick={chooseLocation} focusPoint={focusPoint}
                    userLocation={userLocation} onLocate={locate} naverKey={naverKey} />
                  {locationError || outside ? (
                    <FieldError id="report-location-error">{locationError ||
                      t("관악캠퍼스 안에서 위치를 선택해 주세요.", "Select a location within Gwanak Campus.")}</FieldError>
                  ) : (
                    <p id="report-location-status" className="reportHint reportLocationStatus" aria-live="polite">
                      <MapPin size={14} aria-hidden="true" />
                      {pick ? t("위치를 정했어요. 다시 누르면 핀이 옮겨져요.", "Location selected. Tap again to move the pin.")
                        : t("아직 위치를 정하지 않았어요.", "No location selected.")}
                    </p>
                  )}
                </div>
                {duplicate && (
                  <div className="reportDuplicate" role="status">
                    <span>{error?.text}<strong>{name(duplicate, lang)}</strong></span>
                    <button type="button" className="textbtn" onClick={() => go({ page: "restaurant", id: duplicate.id })}>
                      {t("식당 보기", "View restaurant")}
                    </button>
                  </div>
                )}
              </ReportSection>
              <ReportSection title={t("추가 정보", "Additional information")} qualifier={t("선택", "Optional")}>
                <Label text={t("주소 또는 건물", "Address or building")}>
                  <input value={values.address}
                    placeholder={t("예: 220동 1층", "e.g. Building 220, floor 1")}
                    onChange={(event) => val("address", event.target.value)} />
                </Label>
                <Label text={t("전화번호", "Phone number")}>
                  <input type="tel" value={values.phone}
                    placeholder={t("예: 02-880-0000", "e.g. 02-880-0000")}
                    onChange={(event) => val("phone", event.target.value)} />
                </Label>
              </ReportSection>
            </>
          )}
          {withFields && (
            <>
              <ReportSection title={t("식재료 정보", "Ingredient information")}>
                <p className="reportHint">{t("불확실한 정보는 ‘미확인’으로 입력합니다.",
                  "Select “Unknown” when you are unsure.")}</p>
                <div className="reportIngredientList">
                  {fields.map((key) => (
                    <IngredientChoice key={key} field={key} value={values[key]}
                      original={edit ? m.ingredients?.[key] || "unknown" : undefined} onChange={val} />
                  ))}
                </div>
                {newMenu && <MeatInput value={Boolean(values.unidentifiedMeat)} onChange={setUnidentifiedMeat} />}
              </ReportSection>
              <ReportSection title={t("정보 수집 경로", "Information source")}
                qualifier={methodRequired ? t("필수", "Required") : t("선택", "Optional")}>
                <SelectField className="reportMethod" ref={methodInput} value={method}
                  aria-label={t("정보 수집 경로", "Information source")}
                  aria-required={methodRequired}
                  aria-invalid={methodError ? true : undefined}
                  aria-describedby={methodError ? "report-method-error" : !methodRequired ? "report-method-hint" : undefined}
                  onChange={(event) => {
                    setMethod(event.target.value);
                    if (methodError && event.target.value) setError(null);
                  }}>
                  <option value="">{t("수집 경로 선택", "Select a source")}</option>
                  {Object.entries(methods).map(([key, label]) => <option value={key} key={key}>{label[idx]}</option>)}
                </SelectField>
                {methodError ? <FieldError id="report-method-error">{methodError}</FieldError>
                  : !methodRequired && <p className="reportHint" id="report-method-hint">
                    {t("식재료를 입력하면 필수로 바뀌어요.", "A source is required when you provide ingredient information.")}
                  </p>}
              </ReportSection>
              <ReportSection title={t("메뉴 사진", "Menu photo")} qualifier={t("선택", "Optional")}>
                <ReportPhoto file={file} error={photoError} onChange={(photo) => {
                  setFile(photo);
                  if (photoError) setError(null);
                }} />
              </ReportSection>
            </>
          )}
          <div className="reportSection">
            <Label text={isNotice ? t("자세한 내용 (선택)", "Details (optional)") : t("메모 (선택)", "Notes (optional)")}>
              <textarea rows={isNotice ? 4 : 3} maxLength={1500} value={memo}
                placeholder={type === "close" ? t("예: 6월부터 문을 닫았어요", "e.g. It has been closed since June.")
                  : type === "end" ? t("예: 메뉴판에서 빠졌어요", "e.g. It was removed from the menu board.")
                  : withFields ? t("예: 직원분이 육수는 채수라고 알려 주셨어요", "e.g. Staff confirmed the broth is made with vegetables.")
                  : undefined}
                onChange={(event) => setMemo(event.target.value)} />
            </Label>
          </div>
        </div>
        <ActionFooter className="actions">
          {alreadyPending || error?.code === "duplicateReport" ? (
            <p className="reportPendingNotice" role="alert" tabIndex={-1} ref={submitError}>
              <Info size={18} aria-hidden="true" />
              {alreadyPending
                ? type === "close" ? t("이 식당의 폐점 신고가 이미 검토 대기 중이에요.", "A closure report for this restaurant is already awaiting review.")
                  : t("이 메뉴의 판매 종료 신고가 이미 검토 대기 중이에요.", "A report for this menu item is already awaiting review.")
                : error.text}
            </p>
          ) : error && !error.field && !duplicate && (
            <p className="errorbanner" role="alert" tabIndex={-1} ref={submitError}>{error.text}</p>
          )}
          <PrimaryButton type="submit" aria-busy={busy}
            disabled={busy || alreadyPending || error?.code === "duplicateReport" || (edit && !Object.keys(changes).length)}>
            {busy ? t("제출 중…", "Submitting…")
              : type === "close" ? t("폐점 신고하기", "Submit closure report")
                : type === "end" ? t("판매 종료 신고하기", "Submit discontinued menu report")
                  : newR ? t("식당 추가 제보하기", "Submit new restaurant")
                    : newMenu ? t("메뉴 추가 제보하기", "Submit new menu item")
                      : t("수정 제보하기", "Submit correction")}
          </PrimaryButton>
        </ActionFooter>
      </form>
    </main>
  );
}
function ReceiptDetails({ report }) {
  const { idx, t } = useApp();
  const changes = report.changes || {};
  const details = [
    ...("en" in changes ? [[t("영문 이름", "English name"), changes.en || t("없음", "None")]] : []),
    ...fields.filter((key) => states[changes[key]])
      .map((key) => [ingredients[key][idx], states[changes[key]][idx]]),
    ...(changes.address ? [[t("주소", "Address"), changes.address]] : []),
    ...(changes.phone ? [[t("전화번호", "Phone number"), changes.phone]] : []),
    ...(methods[report.method] ? [[t("정보 수집 경로", "Information source"), methods[report.method][idx]]] : []),
    ...(report.photo || changes.photo ? [[t("사진", "Photo"), t("1장 첨부", "1 attached")]] : []),
    ...(report.memo ? [[t("메모", "Note"), t("첨부됨", "Included")]] : []),
  ];
  return details.length > 0 && (
    <div className="receiptDetails">
      <dt>{t("제보 내용", "Report details")}</dt>
      <dd>
        <ul>
          {details.map(([label, value]) => <li key={label}>{label} · {value}</li>)}
        </ul>
      </dd>
    </div>
  );
}

export function ReportReceipt({ report }) {
  const { idx, t, back, go, db, refresh } = useApp();
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const title = t("제보 접수", "Report received");
  return (
    <main className="flowScreen contributionScreen receiptScreen">
      <FlowBar title={title} />
      <div className="flowBody flowContent receiptBody">
        {report ? (
          <>
            <CircleCheck size={36} aria-hidden="true" />
            <h1 ref={heading} tabIndex={-1}>{t("제보를 접수했어요", "Report received")}</h1>
            <p>{t("운영진이 제보를 검토합니다. 처리 결과는 ‘내 제보’에서 확인할 수 있습니다.",
              "An operator will review your report. Check My reports for the outcome.")}</p>
            <dl className="receiptFacts">
              <div><dt>{t("제보 유형", "Report type")}</dt><dd>{types[report.type]?.[idx]}</dd></div>
              <div><dt>{t("대상", "Subject")}</dt><dd>{report.title}</dd></div>
              <div><dt>{t("상태", "Status")}</dt><dd>{statuses[report.status]?.[idx]}</dd></div>
              <ReceiptDetails report={report} />
            </dl>
          </>
        ) : (
          <h1 ref={heading} tabIndex={-1}>{t("해당 제보를 찾을 수 없습니다.", "This report is unavailable.")}</h1>
        )}
      </div>
      <ActionFooter>
        <SecondaryButton type="button" onClick={() => {
          if (!db?.reports.some((entry) => entry.id === report?.id)) void refresh();
          go(report ? { page: "my", id: report.id } : { page: "my" }, true);
        }}>{t("내 제보 보기", "View my reports")}</SecondaryButton>
        <PrimaryButton type="button" onClick={back}>{t("확인", "Done")}</PrimaryButton>
      </ActionFooter>
    </main>
  );
}
