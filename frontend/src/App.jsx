import { preferences } from "./storage";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ClipboardList,
  ClipboardCheck,
  Map as MapIcon,
  ChevronDown,
  LogOut,
  UserRound,
  X,
} from "lucide-react";
import {
  remote, fromSession, signOut, readDb, takeGoogleCallback, finishGoogleSignIn, watchCatalogChanges,
} from "./store";
import { Context, LookupFailure } from "./common";
import { name } from "./domain";
import Reports from "./Reports";
import { ReportForm, ReportReceipt } from "./Contribution";
import Explorer from "./Explorer";
import CatalogDetail from "./CatalogDetail";
import "./style.css";
import "./catalog.css";
import "./contribution.css";
const rootRoute = { page: "home" };
import AccountScreen from "./AccountScreen";
import { RestaurantIntake, MenuIntake, IngredientIntake } from "./AdminIntake";
import "./app-shell.css";
const intakePages = ["intake-restaurant", "intake-menus", "intake-ingredients"];
function routeFromHash() {
  try {
    return Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  } catch {
    return rootRoute;
  }
}
function loginDestination(next) {
  try {
    const requested = JSON.parse(next || "{}");
    if (["home", "my", "restaurant", "menu", "form"].includes(requested?.page))
      return requested;
  } catch {}
  return rootRoute;
}
function Brand() {
  return (
    <span className="brand">
      <span className="brandIcon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="19" height="19">
          <path fill="currentColor" fillRule="evenodd"
            d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0ZM15 10a3 3 0 1 1-6 0a3 3 0 0 1 6 0Z" />
        </svg>
      </span>
      잇:다
    </span>
  );
}
function AccountMenu({ user, t, onLogout }) {
  const [open, setOpen] = useState(false);
  const container = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return;
    function dismissOutside(event) {
      if (!container.current?.contains(event.target)) setOpen(false);
    }
    function dismissOnEscape(event) {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [open]);
  return (
    <div ref={container} className="itdaAccount" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button type="button" className="headLogin" ref={trigger}
        aria-label={t("내 계정", "Account")} aria-expanded={open}
        onClick={() => setOpen(!open)}>
        <UserRound size={18} aria-hidden="true" />
        <span>{user.name || t("내 계정", "Account")}</span>
        <ChevronDown size={16} className="itdaAccountChevron" aria-hidden="true" />
      </button>
      {open && (
        <div className="itdaAccountPanel">
          <div>
            <strong>{user.name}</strong>
            <p>{user.admin ? t("운영진 계정", "Operator account") : t("학생 계정", "Student account")}</p>
          </div>
          <button type="button" onClick={() => {
            setOpen(false);
            trigger.current?.focus();
            onLogout();
          }}>
            <LogOut size={18} aria-hidden="true" />
            {t("로그아웃", "Sign out")}
          </button>
        </div>
      )}
    </div>
  );
}
function App() {
  const [lang, setLang] = useState(
      () =>
        preferences.getItem("itda.lang") ||
        (navigator.language.startsWith("ko") ? "ko" : "en"),
    ),
    idx = lang === "ko" ? 0 : 1,
    t = (ko, en) => (idx ? en : ko);
  const [route, setRoute] = useState(routeFromHash),
    [user, setUser] = useState(null),
    [ready, setReady] = useState(!remote),
    [{ db, failures, hasCompleteSnapshot }, setSnapshot] = useState({
      db: null, failures: [], hasCompleteSnapshot: false,
    }),
    [notice, setNotice] = useState(""),
    [googleError, setGoogleError] = useState(false),
    [receipt, setReceipt] = useState(null),
    [selected, setSelected] = useState([]),
    [userLocation, setLocation] = useState(null);
  const seq = useRef(0),
    timer = useRef(null);
  const go = useCallback((r, replace = false) => {
    const hash = new URLSearchParams(r).toString();
    try {
      history[replace ? "replaceState" : "pushState"](
        { itda: true },
        "",
        "#" + (r.page === "home" ? "" : hash),
      );
    } catch {}
    setGoogleError(false);
    setRoute(r);
    window.scrollTo(0, 0);
  }, []);
  const back = () => {
    if (history.state?.itda && location.hash) history.back();
    else go(rootRoute, true);
  };
  const refresh = useCallback(async () => {
    const n = ++seq.current;
    try {
      const snapshot = await readDb();
      if (n === seq.current) setSnapshot((previous) => ({
        failures: snapshot.failures,
        hasCompleteSnapshot: previous.hasCompleteSnapshot || !snapshot.failures.length,
        db: {
          // Existing forms can keep their fetched catalog and draft while a refresh fails.
          restaurants: snapshot.failures.includes("restaurants") && previous.db
            ? previous.db.restaurants : snapshot.db.restaurants,
          menus: snapshot.failures.includes("menus") && previous.db
            ? previous.db.menus : snapshot.db.menus,
          reports: snapshot.db.reports,
        },
      }));
      // Submission and review checks still require a complete snapshot.
      return snapshot.failures.length ? null : snapshot.db;
    } catch {
      if (n === seq.current) setSnapshot((previous) => ({
        db: previous.db || { restaurants: [], menus: [], reports: [] },
        failures: ["restaurants", "menus", "reports"],
        hasCompleteSnapshot: previous.hasCompleteSnapshot,
      }));
      return null;
    }
  }, []);
  const toast = useCallback((s) => {
    clearTimeout(timer.current);
    setNotice(s);
    timer.current = setTimeout(() => setNotice(""), 4500);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t("잇다 · 캠퍼스 식당 지도", "Itda · Campus dining map");
    preferences.setItem("itda.lang", lang);
  }, [lang]);
  useEffect(() => {
    const update = () => {
      setGoogleError(false);
      setRoute(routeFromHash());
    };
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  useEffect(() => {
    if (!remote) {
      return;
    }
    const { data } = remote.auth.onAuthStateChange((_, s) => {
      setUser(fromSession(s));
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    const callback = takeGoogleCallback();
    if (!callback) return;
    const fail = () => {
      go(loginDestination(callback.origin), true);
      setGoogleError(true);
    };
    if (!callback.code) {
      fail();
      return;
    }
    finishGoogleSignIn(callback.code).then((account) => {
      setUser(account);
      go(loginDestination(callback.next), true);
    }, fail);
  }, [go]);
  useEffect(() => {
    if (!ready) return;
    refresh();
    const sync = (e) => {
      refresh();
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [user?.id, ready, refresh]);
  useEffect(() => {
    if (ready && (route.page === "admin" || intakePages.includes(route.page)) && !user?.admin)
      go(rootRoute, true);
  }, [route.page, user?.admin, ready]);
  const auth = (target) => {
    if (user) {
      if (target) go(target);
      return;
    }
    if (!["login", "signup"].includes(route.page))
      go({ page: "login", next: JSON.stringify(target || route), origin: JSON.stringify(route) });
  };
  function finishLogin(account) {
    setUser(account);
    const next = loginDestination(route.next);
    go(account.admin && next.page === "home" ? { page: "admin" } : next, true);
  }
  function finishReport(report) {
    setReceipt(report);
    go({ page: "submitted", id: report.id }, true);
    void refresh();
  }
  async function logout() {
    try {
      await signOut();
    } catch {
      toast(
        t(
          "이 브라우저에서 로그아웃했어요. 서버에서 세션 종료를 확인하지 못했어요.",
          "You’re signed out in this browser. The server couldn’t confirm the session ended.",
        ),
      );
    } finally {
      // Supabase clears the local session before requesting server-side revocation.
      setReceipt(null);
      setUser(null);
      go(rootRoute);
    }
  }
  const locate = () => {
    if (!navigator.geolocation) {
      toast(
        t(
          "현재 위치를 확인할 수 없어 인문대학 1동을 기준으로 표시합니다.",
          "Using Humanities Building 1 as the distance reference.",
        ),
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocation({ lat: p.coords.latitude, lng: p.coords.longitude });
        toast(
          t(
            "현재 위치를 반영했습니다.",
            "Distances updated using your location.",
          ),
        );
      },
      () => {
        setLocation(null);
        toast(
          t(
            "위치 확인이 어려워 인문대학 1동을 기준으로 표시합니다.",
            "Location unavailable. Using Humanities Building 1.",
          ),
        );
      },
      { timeout: 8000 },
    );
  };
  useEffect(() => {
    let active = true;
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((permission) => {
        if (active && permission.state === "granted")
          navigator.geolocation?.getCurrentPosition(
            (p) => {
              if (active)
                setLocation({
                  lat: p.coords.latitude,
                  lng: p.coords.longitude,
                });
            },
            () => {},
            { timeout: 8000 },
          );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!ready || !remote) return;
    const stopWatching = watchCatalogChanges(refresh);
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      stopWatching();
    };
  }, [ready, refresh]);
  const v = {
    idx,
    t,
    lang,
    go,
    back,
    user,
    db,
    failures,
    refresh,
    auth,
    logout,
    toast,
    selected,
    setSelected,
    userLocation,
    locate,
    route,
  };
  const page = route.page || "home",
    inAccount = ["my", "admin"].includes(page);
  const topLevel = page === "home" || inAccount;
  const fullDataPage = page === "form" || intakePages.includes(page);
  const reportsFailed = failures.includes("reports");
  const showReadError = inAccount || page === "submitted"
    ? reportsFailed
    : fullDataPage && failures.length > 0;
  const blockForm = showReadError && !hasCompleteSnapshot;
  const next = loginDestination(route.next);
  const target = next.mid
    ? db?.menus.find((menu) => menu.id === next.mid && menu.rid === next.rid && !menu.hidden)
    : db?.restaurants.find((restaurant) => restaurant.id === next.rid && !restaurant.hidden);
  const subject = name(target, lang);
  const formContext = {
    menu: subject && t(subject + "에 메뉴를 추가하려면 로그인해 주세요.", "Sign in to add a menu item to " + subject + "."),
    edit: subject && t(subject + "의 정보를 수정하려면 로그인해 주세요.", "Sign in to suggest a correction for " + subject + "."),
    close: subject && t(subject + "의 폐점을 신고하려면 로그인해 주세요.", "Sign in to report that " + subject + " has closed."),
    end: subject && t(subject + "의 판매 종료를 신고하려면 로그인해 주세요.", "Sign in to report that " + subject + " is unavailable."),
    restaurant: t("식당을 추가하려면 로그인해 주세요.", "Sign in to add a restaurant."),
  };
  const loginContext = next.page === "form"
    ? formContext[next.type] || t("제보하려면 로그인해 주세요.", "Sign in to submit a report.")
    : next.page === "my" ? t("내 제보를 확인하려면 로그인해 주세요.", "Sign in to view your reports.") : "";
  const submittedReport = user && page === "submitted"
    ? db?.reports.find((row) => row.id === route.id && row.uid === user.id) ||
      (receipt?.id === route.id && receipt.uid === user.id ? receipt : null)
    : null;
  return (
    <Context.Provider value={v}>
      <div className="itdaFrame">
        <header className={`itdaHeader ${topLevel ? "itdaTopLevel" : "itdaChildHeader"}`}>
          <div className="headerinner">
            <button
              className="brandBtn"
              onClick={() => go(rootRoute)}
              aria-label={t("잇다 홈", "Itda home")}
            >
              <Brand />
            </button>
            <nav className="itdaNavigation" aria-label={t("주요 메뉴", "Main menu")}>
              <button
                aria-current={page === "home" ? "page" : undefined}
                onClick={() => go(rootRoute)}
              >
                <MapIcon aria-hidden="true" />
                {t("식당 찾기", "Explore")}
              </button>
              {user && (
                <button aria-current={page === "my" ? "page" : undefined} onClick={() => go({ page: "my" })}>
                  <ClipboardList aria-hidden="true" />{t("내 제보", "My reports")}
                </button>
              )}
              {user?.admin && (
                <button aria-current={page === "admin" ? "page" : undefined} onClick={() => go({ page: "admin" })}>
                  <ClipboardCheck aria-hidden="true" />{t("제보 관리", "Review")}
                </button>
              )}
            </nav>
            <div className="headright">
              <div className="itdaLanguages" role="group" aria-label={t("언어", "Language")}>
                <button type="button" lang="ko" aria-pressed={!idx} onClick={() => setLang("ko")}
                  aria-label={idx ? "한국어로 전환" : "한국어"}>한국어</button>
                <button type="button" lang="en" aria-pressed={Boolean(idx)} onClick={() => setLang("en")}
                  aria-label={idx ? "English" : "Switch to English"}>EN</button>
              </div>
              {user ? (
                <AccountMenu key={page + user.id} user={user} t={t} onLogout={logout} />
              ) : (
                <button type="button" className="headLogin" onClick={() => auth(null)}>
                  {t("로그인", "Sign in")}
                </button>
              )}
            </div>
          </div>
        </header>
        <div className={`itdaShell ${topLevel ? "itdaRootShell" : ""} ${page === "home" ? "itdaHomeShell" : page === "intake-ingredients" ? "itdaGridShell" : ""}`}>
        {googleError && (
          <div className="errorbanner" role="alert">
            {t("Google 로그인을 완료하지 못했어요. 다시 시도해 주세요.", "Google sign-in was not completed. Please try again.")}
          </div>
        )}
        {showReadError && (
          <LookupFailure>
            {reportsFailed
              ? t("제보 목록을 불러오는 데 실패했습니다. 다시 시도해 주세요.", "Could not load the reports. Please try again.")
              : t("목록을 불러오는 데 실패했습니다.", "Could not load the list.")}
          </LookupFailure>
        )}
        {["login", "signup"].includes(page) ? (
          <AccountScreen
            key={page}
            signup={page === "signup"}
            loginContext={loginContext}
            onSwitch={(signup) =>
              go({ ...route, page: signup ? "signup" : "login" }, true)
            }
            onSuccess={finishLogin}
          />
        ) : !db ? (
          <main className="main">{t("불러오는 중…", "Loading…")}</main>
        ) : (
          db && (
            <>
              <div className="itdaExplorer" hidden={page !== "home"}>
                <Explorer />
              </div>
              {["restaurant", "menu"].includes(page) && (
                <CatalogDetail key={page + route.id} />
              )}
              {page === "form" && !blockForm &&
                (user ? (
                  <ReportForm key={JSON.stringify(route)} onSubmitted={finishReport} />
                ) : (
                  ready && (
                    <main className="main">
                      <button className="primary" onClick={() => auth(route)}>
                        {t("로그인하고 제보하기", "Sign in to contribute")}
                      </button>
                    </main>
                  )
                ))}
              {page === "submitted" && (
                <ReportReceipt report={submittedReport} />
              )}
              {inAccount && !reportsFailed && <Reports key={page} />}
              {user?.admin && !blockForm && page === "intake-restaurant" && <RestaurantIntake />}
              {user?.admin && !blockForm && page === "intake-menus" && <MenuIntake key={route.rid + (route.input || "")} />}
              {user?.admin && !blockForm && page === "intake-ingredients" && <IngredientIntake key={route.rid} />}
            </>
          )
        )}
        </div>
      </div>
      {notice && (
        <div className={`toast ${topLevel ? "itdaRootToast" : ""}`} role="status">
          {notice}
          <button
            onClick={() => setNotice("")}
            aria-label={t("닫기", "Dismiss")}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </Context.Provider>
  );
}
createRoot(document.getElementById("itda-campus-app")).render(<App />);
