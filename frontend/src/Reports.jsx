import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, ClipboardCheck } from "lucide-react";
import { FlowBar, useApp, PrimaryButton, SecondaryButton } from "./common";
import { statuses, types } from "./domain";
import { ReportSheet, formatReportDate, rejectionReason, reportSubject } from "./ReportSheet";
import "./reports.css";

const statusFilters = ["pending", "failed", "approved", "rejected", ""];

export default function Reports() {
  const { db, user, idx, lang, t, go, route, auth } = useApp();
  const admin = route.page === "admin";
  const [status, setStatus] = useState(admin ? "pending" : "");
  const [type, setType] = useState("");
  const [item, setItem] = useState(null);
  const heading = useRef(null);
  const opener = useRef(null);
  useEffect(() => {
    if (item !== null) return;
    if (opener.current && !opener.current.isConnected) heading.current?.focus();
    opener.current = null;
  }, [item]);
  const title = admin ? t("운영진 검토 목록", "Operator review queue") : t("내 제보", "My reports");
  if (!user || (admin && !user.admin)) {
    return (
      <main className="flowScreen reportsScreen">
        <FlowBar title={title} />
        <div className="empty">
          <p>{t("로그인하면 보낸 제보를 확인할 수 있어요.", "Sign in to view your reports.")}</p>
          <PrimaryButton onClick={() => auth({ page: "my" })}>{t("로그인", "Sign in")}</PrimaryButton>
        </div>
      </main>
    );
  }

  const mine = db.reports.filter((r) => r.uid === user.id);
  const accessible = admin ? db.reports : mine;
  const byType = accessible.filter((r) => !type || r.type === type);
  const counts = byType.reduce((result, r) => {
    result[r.status] = (result[r.status] || 0) + 1;
    return result;
  }, {});
  const rows = byType.filter((r) => !status || r.status === status)
    .sort((a, b) => {
      const order = a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);
      return admin && status === "pending" ? order : -order;
    });
  const report = accessible.find((r) => r.id === item);
  const filters = (
    <div className="reportFilters">
      <div className="reportStatusFilters" role="group" aria-label={t("처리 상태", "Review status")}>
        {statusFilters.map((key) => (
          <button type="button" key={key} aria-pressed={status === key} onClick={() => setStatus(key)}>
            {status === key && <Check size={15} aria-hidden="true" />}
            {key ? statuses[key][idx] : t("전체", "All")}
            {" "}<span>{key ? counts[key] || 0 : byType.length}</span>
          </button>
        ))}
      </div>
      <select aria-label={t("제보 유형", "Report type")} value={type} onChange={(e) => setType(e.target.value)}>
        <option value="">{t("모든 유형", "All types")}</option>
        {Object.entries(types).map(([key, label]) => <option key={key} value={key}>{label[idx]}</option>)}
      </select>
    </div>
  );
  return (
    <main className="flowScreen reportsScreen">
      <div className="reportListIntro">
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        <p>{admin
          ? t(`${user.name} 운영진 계정으로 로그인했어요.`, `Signed in as operator ${user.name}.`)
          : t("보내 주신 정보는 운영진 확인 후 반영됩니다.", "Operators review submitted information before it is published.")}</p>
      </div>
      {admin && filters}
      {rows.length > 0 ? (
        <ul className="reportList">
          {rows.map((r) => {
            const subject = reportSubject(r, db, lang);
            return (
              <li key={r.id}>
                <button type="button" className="reportRow" aria-haspopup="dialog"
                  aria-current={!admin && r.id === route.id ? true : undefined}
                  onClick={(e) => {
                    opener.current = e.currentTarget;
                    e.currentTarget.focus({ preventScroll: true });
                    setItem(r.id);
                  }}>
                  <div className="reportRowText">
                    <strong>{subject.title}</strong>
                    <small>
                      <span>{types[r.type]?.[idx]}</span> · <time dateTime={r.created_at}>{formatReportDate(r.created_at, idx, true)}</time>
                      {r.mid && subject.restaurant ? " · " + subject.restaurant : ""}
                    </small>
                    {admin && <small>{t("제보자", "Reported by")} · {r.author || t("정보 없음", "Information unavailable")}</small>}
                    {!admin && r.status === "rejected" && r.reason && (
                      <small className="reportRejectionPreview">
                        {t("반려 사유", "Rejection reason")} · {rejectionReason(r.reason, idx)}
                      </small>
                    )}
                  </div>
                  <span className={`status ${r.status}`}>{statuses[r.status]?.[idx]}</span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="empty reportListEmpty">
          <ClipboardCheck size={24} aria-hidden="true" />
          <p>{admin || mine.length
            ? t("조건에 맞는 제보가 없습니다.", "No reports match these filters.")
            : t("아직 제출한 제보가 없습니다.", "You haven’t submitted any reports yet.")}</p>
          {!admin && !mine.length ? (
            <PrimaryButton type="button" onClick={() => go({ page: "home" })}>
              {t("식당 찾기", "Find restaurants")}
            </PrimaryButton>
          ) : (type || status !== (admin ? "pending" : "")) && (
            <SecondaryButton type="button" onClick={() => {
              setStatus(admin ? "pending" : "");
              setType("");
            }}>{t("조건 초기화", "Reset filters")}</SecondaryButton>
          )}
        </div>
      )}
      {report && <ReportSheet key={report.id} report={report} admin={admin} close={() => setItem(null)} />}
    </main>
  );
}
