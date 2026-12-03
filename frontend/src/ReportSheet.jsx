import React, { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { Dialog, Label, Photo, message, useApp, PrimaryButton, SecondaryButton } from "./common";
import { currentField, fields, ingredients, labels, methods, name, states, statuses, types } from "./domain";
import { naverKey, review } from "./store";
import CampusMap from "./CampusMap";

const reasons = [
  ["근거 부족", "Insufficient evidence"],
  ["중복 제보", "Duplicate report"],
  ["기존 정보와 동일", "Already up to date"],
  ["부적절한 내용", "Inappropriate content"],
  ["기타", "Other"],
];
const dates = ["ko-KR", "en-GB"].map((locale) => new Intl.DateTimeFormat(locale, {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul",
}));
const calendarDates = ["ko-KR", "en-GB"].map((locale) => new Intl.DateTimeFormat(locale, {
  year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Seoul",
}));
export function formatReportDate(value, idx, dateOnly = false) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? (dateOnly ? calendarDates : dates)[idx].format(date) : "—";
}

export function reportSubject(report, db, lang) {
  const restaurant = db.restaurants.find((row) => row.id === report.rid);
  const menu = db.menus.find((row) => row.id === report.mid && row.rid === report.rid);
  const label = report.title || "";
  const prefix = restaurant?.ko ? restaurant.ko + " · " : "";
  const separator = prefix && label.startsWith(prefix) ? prefix.length - 3 : label.indexOf(" · ");
  const parent = name(restaurant, lang) || (report.mid && separator >= 0 ? label.slice(0, separator) : "");
  const subject = report.mid && separator >= 0 ? label.slice(separator + 3) : label;
  const localizedMenu = lang === "en" && (report.type === "menu" ? report.changes?.en
    : subject === menu?.ko ? menu?.en : "");
  const localizedRestaurant = lang === "en" && (report.type === "restaurant" ? report.changes?.en
    : subject === restaurant?.ko ? restaurant?.en : "");
  return {
    title: (report.mid ? localizedMenu : localizedRestaurant) || subject ||
      name(report.mid ? menu : restaurant, lang) || "—",
    restaurant: parent,
  };
}
export function rejectionReason(value, idx) {
  return reasons.find((reason) => reason.includes(value))?.[idx] || value;
}
function failureReason(report, t, idx) {
  const errors = {
    HIGHER_PRIORITY_REPORT: "conflict",
    DUPLICATE_RESTAURANT: "duplicateRestaurant",
    DUPLICATE_RECORD: report.type === "restaurant" ? "duplicateRestaurant" : "duplicateMenu",
    RESTAURANT_UNAVAILABLE: "missing",
    MENU_UNAVAILABLE: "missing",
  };
  return message({ message: errors[report.reason] }, idx,
    t("제보를 공개 정보에 반영하지 못했습니다. 운영진이 다시 시도할 수 있습니다.",
      "The report could not be published. An operator can retry."));
}
function outcome(report, key, t) {
  if (report.status === "approved") {
    if (!Array.isArray(report.approved_keys)) return ["", t("확인 불가", "Unavailable")];
    return report.approved_keys.includes(key)
      ? ["applied", t("반영됨", "Applied")]
      : ["excluded", t("반영 안 됨", "Not applied")];
  }
  if (report.status === "rejected") return ["excluded", t("반영 안 됨", "Not applied")];
  if (report.status === "failed") return ["failed", t("반영 실패", "Publish failed")];
  return ["pending", t("검토 대기", "Pending")];
}
function ReportFacts({ rows }) {
  return (
    <dl className="sheetFacts">
      {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}
function Comparison({ report, entries, target, canSelect, selected, required, toggle, busy, location, reviewingRestaurant }) {
  const { t, idx, lang } = useApp();
  const missingAddress = reviewingRestaurant && !report.changes?.address;
  const visibleEntries = entries.filter(([key]) =>
    !((location || reviewingRestaurant) && (key === "lat" || key === "lng")) &&
    !(missingAddress && key === "address"),
  );
  if (location) visibleEntries.push(["location", location]);
  const addressLabel = t("주소", "Address");
  const fmt = (key, value) => fields.includes(key) ? states[value || "unknown"]?.[idx] || "—" : String(value ?? "") || "—";
  return (
    <section className="reportSheetSection" aria-labelledby="report-changes">
      <h3 id="report-changes">{report.type === "edit" ? t("변경 요청", "Requested changes")
        : canSelect ? t("승인 항목", "Items for approval") : t("제보 항목", "Reported items")}</h3>
      <table className="reportComparison" aria-labelledby="report-changes">
        <thead>
          <tr>
            <th scope="col">{t("항목", "Item")}</th>
            <th scope="col">{t("반영 여부", "Outcome")}</th>
            <th scope="col">{t("현재 값", "Current value")}</th>
            <th scope="col">{t("제보 값", "Reported value")}</th>
          </tr>
        </thead>
        <tbody>
          {missingAddress && (
            <tr>
              <th scope="row">{addressLabel}</th>
              <td>—</td>
              <td>—</td>
              <td>{t("입력된 주소 없음", "No address provided")}</td>
            </tr>
          )}
          {visibleEntries.map(([key, value]) => {
            if (key === "location") {
              const [state, mark] = outcome(report, "lat", t);
              return (
                <tr key={key} data-field={key}>
                  <th scope="row">{t("지도 위치", "Map location")}</th>
                  <td className="sheetFieldOutcome" data-outcome={state}>{mark}</td>
                  <td>—</td>
                  <td>{t("아래 지도 참고", "See map below")}</td>
                </tr>
              );
            }
            const label = reviewingRestaurant && key === "address" ? addressLabel : labels[key]?.[idx] || key;
            const current = target && currentField(target, key);
            const [state, mark] = outcome(report, key, t);
            const locked = required.includes(key);
            return (
              <tr key={key} data-field={key}>
                <th scope="row">
                  {canSelect ? (
                    <label>
                      <input type="checkbox" checked={selected.includes(key)} disabled={busy || locked}
                        onChange={() => toggle(key)} />
                      <span>{label}{locked && <small className="sheetRequired"> {t("필수", "Required")}</small>}</span>
                    </label>
                  ) : label}
                </th>
                <td className="sheetFieldOutcome" data-outcome={state}>{mark}</td>
                <td>{!target ? "—" : key === "photo" && current ? <Photo path={current} className="menuPhoto" /> : fmt(key, current)}</td>
                <td className={current !== value ? "sheetDifferent" : undefined}>
                  {key === "photo" && value ? <Photo path={value} className="menuPhoto" /> : fmt(key, value)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {location && (
        <div className="sheetLocationMap">
          <CampusMap lang={lang} pick={location} focusPoint={location} controls={false} naverKey={naverKey} />
        </div>
      )}
    </section>
  );
}

export function ReportSheet({ report: r, admin, close }) {
  const { db, user, t, idx, lang, go, refresh } = useApp();
  const [mode, setMode] = useState("review");
  const [selection, setSelection] = useState([]);
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(false);
  const actionHeading = useRef(null);
  const reviewButton = useRef(null);
  const returned = useRef(false);
  const mounted = useRef(false);
  const isCurrent = r.status === "pending" || r.status === "failed";
  const canReview = admin && user?.admin && isCurrent;
  const action = canReview && !unconfirmed ? mode : "review";
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (action !== "review") {
      actionHeading.current?.focus();
      returned.current = true;
    } else if (returned.current) {
      reviewButton.current?.focus();
      returned.current = false;
    }
  }, [action]);

  const restaurant = db.restaurants.find((row) => row.id === r.rid && !row.hidden);
  const menu = r.mid && db.menus.find((row) => row.id === r.mid && !row.hidden);
  const target = r.mid ? menu : restaurant;
  const entries = Object.entries(r.changes || {});
  const reviewingRestaurant = admin && r.type === "restaurant";
  const lat = r.changes?.lat;
  const lng = r.changes?.lng;
  const location = React.useMemo(() => r.type === "restaurant" && Number.isFinite(lat) && Number.isFinite(lng)
    ? { lat, lng } : null, [r.type, lat, lng]);
  const required = entries.map(([key]) => key).filter((key) =>
    r.type === "restaurant" ? ["ko", "lat", "lng"].includes(key) : r.type === "menu" && key === "ko",
  );
  const selected = entries.map(([key]) => key).filter((key) => required.includes(key) || selection.includes(key));
  const hidesTarget = ["close", "end"].includes(r.type);
  const why = reason === "4" ? other.trim() : reasons[reason]?.[idx] || "";
  const related = admin ? db.reports.filter((row) =>
    row.id !== r.id && row.rid === r.rid && row.status === "pending" && (!r.mid || row.mid === r.mid),
  ).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)) : [];
  const published = r.status === "approved" && restaurant && target && !hidesTarget;

  async function reloadOutcome() {
    setBusy(true);
    const data = await refresh();
    if (!mounted.current) return;
    if (data?.reports.some((row) => row.id === r.id)) {
      setError("");
      setUnconfirmed(false);
    } else {
      setError(t("처리 결과를 불러오지 못했습니다. 다시 확인해 주세요.", "Could not load the review outcome. Check again."));
    }
    setBusy(false);
  }
  async function decide(approve) {
    if (!canReview || busy || unconfirmed || (approve ? !hidesTarget && !selected.length : !why)) return;
    setBusy(true);
    setError("");
    let failure;
    try {
      await review(r.id, approve, approve ? selected : [], why, user);
    } catch (e) {
      failure = e;
    }
    const data = await refresh();
    if (!mounted.current) return;
    const updated = data?.reports.find((row) => row.id === r.id);
    if (!updated || (!failure && updated.status !== (approve ? "approved" : "rejected"))) {
      setUnconfirmed(true);
      setError(t("처리 결과를 불러오지 못했습니다. 다시 확인해 주세요.", "Could not load the review outcome. Check again."));
    } else if (failure?.message === "already") {
      setError(message(failure, idx));
    } else if (failure && (updated.status === "pending" ||
        (updated.status === "failed" && failure.message !== "applyFailed"))) {
      setError(message(failure, idx, t("처리에 실패했습니다. 다시 시도해 주세요.", "Review failed. Please try again.")));
    }
    if (!updated || updated.status !== "pending") setMode("review");
    setBusy(false);
  }

  const subject = reportSubject(r, db, lang);
  const approveLabel = r.status === "failed" ? t("다시 반영", "Retry approval")
    : hidesTarget ? t("승인", "Approve") : t("선택 항목 승인", "Approve selected");
  const cancel = <SecondaryButton type="button" disabled={busy} onClick={() => {
    setError("");
    setMode("review");
  }}>{t("취소", "Cancel")}</SecondaryButton>;
  const footer = (canReview || error || published || unconfirmed) && (
    <>
      {error && <p className="errorbanner" role="alert">{error}</p>}
      {unconfirmed ? (
        <SecondaryButton type="button" className="full" disabled={busy} onClick={reloadOutcome}>
          {t("처리 결과 다시 확인", "Check outcome again")}
        </SecondaryButton>
      ) : canReview && (
        <>
          {action === "review" && !hidesTarget && (
            <p className="reviewSelection" aria-live="polite">
              {selected.length ? t(`${selected.length}개 항목 선택됨`, `${selected.length} items selected`)
                : t("반영할 항목을 선택해 주세요.", "Select items to publish.")}
            </p>
          )}
          <div className="dialogButtons">
            {action === "review" ? (
              <SecondaryButton type="button" ref={reviewButton} disabled={busy} onClick={() => {
                setError("");
                setMode("reject");
              }}>{t("반려", "Reject")}</SecondaryButton>
            ) : cancel}
            <PrimaryButton type="button" aria-busy={busy}
              disabled={busy || (action === "reject" ? !why : !hidesTarget && !selected.length)}
              onClick={() => {
                if (action === "review" && hidesTarget) {
                  setError("");
                  setMode("confirm");
                } else void decide(action !== "reject");
              }}>
              {busy ? t("처리 중", "Processing") : action === "reject"
                ? t("반려하기", "Reject report")
                : action === "confirm" ? t("숨기고 승인", "Hide and approve")
                  : <><Check size={16} aria-hidden="true" />{approveLabel}</>}
            </PrimaryButton>
          </div>
        </>
      )}
      {!unconfirmed && published && (
        <PrimaryButton type="button" className="full" onClick={() => {
          close();
          go({ page: r.mid ? "menu" : "restaurant", id: r.mid || r.rid });
        }}>{t("반영된 정보 보기", "View published record")}</PrimaryButton>
      )}
    </>
  );
  return (
    <Dialog onClose={action === "confirm" ? () => { if (!busy) setMode("review"); } : close}
      title={action === "confirm" ? (r.type === "close" ? t("폐점 신고를 승인할까요?", "Approve the restaurant closure report?")
        : t("판매 종료 신고를 승인할까요?", "Approve the menu item removal report?")) : subject.title}
      layout={action === "confirm" ? "confirm" : "screen"} footer={footer} meta={action !== "confirm" && (
        <p className="reportSheetMeta">
          <span className={`status ${r.status}`}>{statuses[r.status]?.[idx]}</span>
          <span>{types[r.type]?.[idx]}</span>
          <time dateTime={r.created_at}>{formatReportDate(r.created_at, idx, true)}</time>
          {admin && r.author && <span>{r.author}</span>}
        </p>
      )}>
      {action === "reject" ? (
        <section className="reportSheetSection">
          <h3 tabIndex={-1} ref={actionHeading}>{t("반려 사유", "Reason for rejection")}</h3>
          <p className="reportSheetHint">{t("제보한 학생에게 반려 사유가 그대로 보여요.",
            "The student will see this reason.")}</p>
          <fieldset className="rejectionReasons" aria-label={t("반려 사유", "Reason for rejection")}>
            {reasons.map(([ko, en], i) => (
              <label key={ko}>
                <input type="radio" name="rejection-reason" value={i} checked={reason === String(i)}
                  disabled={busy} onChange={(e) => setReason(e.target.value)} />
                <span>{t(ko, en)}</span>
              </label>
            ))}
          </fieldset>
          {reason === "4" && (
            <Label text={t("기타 사유", "Other reason")}>
              <textarea rows={3} maxLength={2000} value={other} disabled={busy}
                placeholder={t("학생에게 전할 반려 사유를 적어 주세요", "Enter a reason to share with the student")}
                onChange={(e) => setOther(e.target.value)} />
            </Label>
          )}
        </section>
      ) : action === "confirm" ? (
        <section className="reportSheetSection">
          <p tabIndex={-1} ref={actionHeading}>{r.type === "close"
            ? t("승인하면 이 식당이 지도와 목록에서 숨겨집니다.", "Approval hides this restaurant from the map and list.")
            : t("승인하면 이 메뉴가 공개 메뉴 목록에서 숨겨집니다.", "Approval hides this menu item from the public menu list.")}</p>
        </section>
      ) : (
        <>
          {!unconfirmed && r.status !== "pending" && (
            <div className={`sheetOutcome ${r.status}`}>
              <strong>{r.status === "rejected" ? t("반려 사유", "Rejection reason") : statuses[r.status]?.[idx]}</strong>
              {r.status === "rejected" && r.reason && <p>{rejectionReason(r.reason, idx)}</p>}
              {r.status === "failed" && <p>{failureReason(r, t, idx)}</p>}
              {r.status === "approved" && hidesTarget && (
                <p>{r.type === "close" ? t("이 식당은 지도와 목록에서 숨겨졌습니다.", "This restaurant was hidden from the map and list.")
                  : t("이 메뉴는 공개 메뉴 목록에서 숨겨졌습니다.", "This menu item was hidden from the public menu list.")}</p>
              )}
              {(r.reviewed_at || r.reviewer) && (
                <ReportFacts rows={[
                  ...(r.reviewed_at ? [[t("처리 일시", "Processed at"),
                    <time dateTime={r.reviewed_at}>{formatReportDate(r.reviewed_at, idx)}</time>]] : []),
                  ...(admin && r.reviewer ? [[t("처리자", "Reviewed by"), r.reviewer]] : []),
                ]} />
              )}
            </div>
          )}
          <section className="reportSheetSection">
            <h3>{t("대상", "Subject")}</h3>
            <ReportFacts rows={[
              [t("식당", "Restaurant"), subject.restaurant || (r.mid ? "—" : subject.title)],
              ...(r.mid ? [[t("메뉴", "Menu item"), subject.title]] : []),
            ]} />
          </section>
          {(entries.length > 0 || reviewingRestaurant) && (
            <Comparison report={r} entries={entries} target={target} canSelect={canReview && !unconfirmed}
              selected={selected} required={required} busy={busy} location={location} reviewingRestaurant={reviewingRestaurant}
              toggle={(key) => setSelection((keys) => keys.includes(key) ? keys.filter((value) => value !== key) : [...keys, key])} />
          )}
          {(r.mid || r.method || r.memo || r.photo) && (
            <section className="reportSheetSection">
              <h3>{t("확인 근거", "Verification details")}</h3>
              <ReportFacts rows={[
                ...(r.mid || r.method ? [[t("정보 수집 경로", "Information source"),
                  methods[r.method]?.[idx] || t("선택하지 않음", "Not selected")]] : []),
                ...(r.mid || r.photo ? [[t("근거 사진", "Evidence photo"), r.photo ? <Photo path={r.photo}
                  alt={t("근거 사진", "Evidence photo")} className="evidencePhoto" /> : t("없음", "None")]] : []),
                ...(r.memo ? [[t("메모", "Notes"), r.memo]] : []),
              ]} />
            </section>
          )}
          {related.length > 0 && (
            <section className="reportSheetSection sheetRelated">
              <h3>{r.mid ? t("같은 메뉴의 다른 대기 제보", "Other pending reports for this menu item")
                : t("같은 식당의 다른 대기 제보", "Other pending reports for this restaurant")}</h3>
              {related.map((row) => (
                <div key={row.id}>
                  <strong>{reportSubject(row, db, lang).title}</strong>
                  <p>{types[row.type]?.[idx]} · {row.author || "—"} · {methods[row.method]?.[idx] || "—"} · {formatReportDate(row.created_at, idx, true)}</p>
                  <p>{Object.entries(row.changes || {}).filter(([key]) => fields.includes(key))
                    .map(([key, value]) => `${ingredients[key][idx]} ${states[value]?.[idx] || "—"}`).join(" · ")}</p>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </Dialog>
  );
}
