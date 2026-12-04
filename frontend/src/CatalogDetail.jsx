import React from "react";
import { ChevronRight, FilePenLine, Flag, ImagePlus, ListPlus, Pencil, Plus } from "lucide-react";
import { FlowBar, formatDistance, useApp, PrimaryButton, SecondaryButton, ActionFooter, LookupFailure, Photo } from "./common";
import { distance, fields, ingredients, matches, methods, name, origin, states, tagList } from "./domain";

function CheckedDate({ date }) {
  const { idx } = useApp();
  const value = new Date(date + "T00:00:00Z");
  return <time dateTime={date}>{Number.isNaN(value.getTime()) ? date : value.toLocaleDateString(
    idx ? "en-US" : "ko-KR", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" },
  )}</time>;
}

function MenuInfo({ menu }) {
  const { idx, t } = useApp();
  const verification = new Map();
  const unrecorded = [];
  for (const key of fields) {
    const evidence = menu.evidence?.[key];
    const method = methods[evidence?.method]?.[idx];
    const date = evidence?.date?.slice(0, 10);
    const memo = evidence?.memo;
    if (!method && !date) {
      unrecorded.push(ingredients[key][idx]);
      continue;
    }
    const groupKey = JSON.stringify([method, date, memo]);
    if (!verification.has(groupKey)) verification.set(groupKey, { method, date, memo, items: [] });
    verification.get(groupKey).items.push(ingredients[key][idx]);
  }
  return (
    <>
      <section className="catalogDetailSection" aria-labelledby="menu-ingredients">
        <h2 id="menu-ingredients">{t("식재료 정보", "Ingredient information")}</h2>
        {matches(menu, ["meat"]) && <p className="catalogMatch">{t("고기 없음", "No meat")}</p>}
        <p className="catalogDetailHelp">{t("기록된 확인 결과를 그대로 보여 드려요",
          "These are the recorded verification results.")}</p>
        <dl className="catalogIngredients">
          {fields.map((key) => {
            const state = menu.ingredients?.[key] || "unknown";
            return (
              <div key={key}>
                <dt>{ingredients[key][idx]}</dt>
                <dd data-state={state}>{states[state][idx]}</dd>
              </div>
            );
          })}
        </dl>
      </section>
      <section className="catalogDetailSection catalogEvidenceSection" aria-labelledby="menu-evidence">
        <h2 id="menu-evidence">{t("확인 근거", "Verification details")}</h2>
        {[...verification].map(([key, { method, date, memo, items }]) => (
          <dl className="catalogDetailFacts catalogEvidence" key={key}>
            {method && <div><dt>{t("정보 수집 경로", "Information source")}</dt><dd>{method}</dd></div>}
            {date && <div><dt>{t("확인일", "Date checked")}</dt><dd><CheckedDate date={date} /></dd></div>}
            <div><dt>{t("확인 항목", "Ingredients checked")}</dt><dd>{items.join(", ")}</dd></div>
            {memo && <div><dt>{t("근거 메모", "Evidence note")}</dt><dd>{memo}</dd></div>}
          </dl>
        ))}
        {unrecorded.length > 0 && (
          <div className="catalogUnrecorded">
            <div>
              <strong>{t("확인 기록 없음", "No verification record")}</strong>
              <span>{unrecorded.join(", ")}</span>
            </div>
            <p>{t("미확인 항목은 식재료 조건 검색에서 충족으로 보지 않아요.",
              "Unknown ingredients do not satisfy ingredient filters.")}</p>
          </div>
        )}
        <p className="catalogDetailHelp catalogVerificationNote">
          {t("조리 도구 공유나 소스 속 성분은 확인 범위에 포함되지 않을 수 있어요. 필요하면 주문 전에 식당에 한 번 더 물어보세요.",
            "Shared utensils and ingredients in sauces may be outside the scope of verification. Ask the restaurant before ordering if needed.")}
        </p>
      </section>
    </>
  );
}

function RestaurantMenus({ restaurant }) {
  const { db, failures, idx, lang, t, selected, go, user } = useApp();
  const menusFailed = failures.includes("menus");
  const rows = db.menus
    .filter((menu) => menu.rid === restaurant.id && !menu.hidden)
    .map((menu) => ({
      menu,
      menuTags: tagList(menu),
      matched: selected.length > 0 && matches(menu, selected),
    }))
    .sort((a, b) =>
      Number(b.matched) - Number(a.matched) || b.menuTags.length - a.menuTags.length ||
      a.menu.ko.localeCompare(b.menu.ko, "ko"),
    );
  return (
    <>
      <section className="catalogDetailSection" aria-labelledby="restaurant-menus">
        <h2 id="restaurant-menus">{t("전체 메뉴", "Full menu")}
          {!menusFailed && <>{" "}<span>{t(`${rows.length}개`, String(rows.length))}</span></>}
        </h2>
        {menusFailed ? (
          <LookupFailure>{t("메뉴 목록을 불러오는 데 실패했습니다.", "Could not load the menu list.")}</LookupFailure>
        ) : rows.length ? (
          <ul className="catalogMenuList">
            {rows.map(({ menu, menuTags, matched }) => (
              <li key={menu.id}>
                <button type="button" className="menuRow"
                  onClick={() => go({ page: "menu", id: menu.id })}>
                  {menu.photo && <Photo path={menu.photo} className="catalogMenuPhoto" />}
                  <span className="catalogMenuText">
                    <strong>{name(menu, lang)}</strong>
                    {menu.en && menu.en !== menu.ko && (
                      <small className="catalogMenuMeta" lang={idx ? "ko" : "en"}>{idx ? menu.ko : menu.en}</small>
                    )}
                    {menuTags.length > 0 && (
                      <small className="catalogMenuMeta">{menuTags.map((tag) => tag.label[idx]).join(" · ")}</small>
                    )}
                    {matched && <small className="catalogMatch">
                      {t("선택 조건 충족", "Matches selected filters")}
                    </small>}
                  </span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : <p>{t("등록된 메뉴가 없습니다.", "No menus have been registered.")}</p>}
      </section>
      {user?.admin && (
        <section className="catalogDetailSection" aria-labelledby="restaurant-operator-tools">
          <h2 id="restaurant-operator-tools">{t("운영진 도구", "Operator tools")}</h2>
          <ul className="catalogMenuList">
            <li>
              <button type="button" className="menuRow" aria-labelledby="bulk-menu-title" onClick={() => go({ page: "intake-menus", rid: restaurant.id })}>
                <ListPlus size={20} aria-hidden="true" />
                <span className="catalogMenuText">
                  <strong id="bulk-menu-title">{t("메뉴 일괄 등록", "Add menus in bulk")}</strong>
                  <small>{t("여러 메뉴를 한 번에 추가해요", "Add multiple menu items at once.")}</small>
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </li>
            <li>
              <button type="button" className="menuRow" aria-labelledby="bulk-photo-title"
                onClick={() => go({ page: "intake-menus", rid: restaurant.id, input: "photo" })}>
                <ImagePlus size={20} aria-hidden="true" />
                <span className="catalogMenuText"><strong id="bulk-photo-title">{t("메뉴판 사진으로 등록", "Register from a menu photo")}</strong></span>
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            </li>
            <li>
              <button type="button" className="menuRow" aria-labelledby="bulk-ingredients-title" onClick={() => go({ page: "intake-ingredients", rid: restaurant.id })}>
                <FilePenLine size={20} aria-hidden="true" />
                <span className="catalogMenuText">
                  <strong id="bulk-ingredients-title">{t("식재료 일괄 입력", "Ingredients in bulk")}</strong>
                  <small>{t("여러 메뉴의 식재료를 한 번에 기록해요", "Record ingredients for multiple menu items at once.")}</small>
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </li>
          </ul>
        </section>
      )}
    </>
  );
}

export default function CatalogDetail() {
  const { route, db, failures, idx, t, lang, auth, userLocation } = useApp();
  const isMenu = route.page === "menu";
  const loadFailed = failures.includes("restaurants") || (isMenu && failures.includes("menus"));
  const menu = isMenu ? db.menus.find((row) => row.id === route.id && !row.hidden) : null;
  const restaurant = db.restaurants.find(
    (row) => row.id === (isMenu ? menu?.rid : route.id) && !row.hidden,
  );
  const entity = isMenu ? menu : restaurant;
  const address = idx ? restaurant?.addressEn || restaurant?.address : restaurant?.address;
  const title = isMenu ? t("메뉴 정보", "Menu information") : t("식당 정보", "Restaurant information");
  const form = (type) => auth({
    page: "form", type, rid: restaurant.id, ...(menu ? { mid: menu.id } : {}),
  });
  const lastChecked = menu && fields
    .map((key) => menu.evidence?.[key]?.date?.slice(0, 10))
    .filter(Boolean).sort().at(-1);
  return (
    <main className="catalogDetail" aria-label={title}>
      <FlowBar title={title} />
      {loadFailed ? (
        <div className="flowBody catalogDetailSection">
          <LookupFailure>{isMenu
            ? t("식재료 정보를 불러오는 데 실패했습니다.", "Could not load ingredient information.")
            : t("식당 정보를 불러오는 데 실패했습니다.", "Could not load restaurant information.")}</LookupFailure>
        </div>
      ) : restaurant && entity ? (
        <>
          <div className="flowBody">
            <div className="catalogDetailIntro">
              {menu && <p>{name(restaurant, lang)}</p>}
              <h1>{name(entity, lang)}</h1>
              {!menu && entity.en && <p>{idx ? entity.ko : entity.en}</p>}
              {!menu && <p className="catalogDetailMeta">{address || t("정보 없음", "Information unavailable")}</p>}
              {menu && (
                <p className="catalogDetailMeta">{lastChecked
                  ? <>{t("마지막 확인", "Last checked")} <CheckedDate date={lastChecked} /></>
                  : t("확인 기록 없음", "No verification record")}</p>
              )}
              {!menu && restaurant.locationNote && <p>{restaurant.locationNote}</p>}
            </div>
            {menu ? <MenuInfo menu={menu} /> : (
              <>
                <dl className="catalogDetailFacts catalogRestaurantFacts">
                  <div>
                    <dt>{t("운영 시간", "Hours")}</dt>
                    <dd>{(idx ? restaurant.hoursEn || restaurant.hours : restaurant.hours) ||
                      t("운영 시간 미확인", "Hours unknown")}</dd>
                  </div>
                  <div>
                    <dt>{t("전화번호", "Phone number")}</dt>
                    <dd>{restaurant.phone ? <a href={`tel:${restaurant.phone}`}>{restaurant.phone}</a>
                      : t("정보 없음", "Information unavailable")}</dd>
                  </div>
                  <div>
                    <dt>{userLocation ? t("현재 위치에서", "From your location")
                      : t("인문대학 1동에서", "From Humanities Building 1")}</dt>
                    <dd>{formatDistance(distance(userLocation || origin, restaurant), t)}</dd>
                  </div>
                </dl>
                <RestaurantMenus restaurant={restaurant} />
              </>
            )}
          </div>
          <ActionFooter className="catalogDetailActions">
            <SecondaryButton type="button" onClick={() => form(menu ? "end" : "close")}>
              <Flag size={16} aria-hidden="true" />
              {menu ? t("판매 종료 신고", "Report discontinued menu")
                : t("폐점 신고", "Report restaurant closure")}
            </SecondaryButton>
            <PrimaryButton type="button" onClick={() => form(menu ? "edit" : "menu")}>
              {menu ? <Pencil size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
              {menu ? t("정보 수정", "Suggest an update") : t("메뉴 추가", "Add a menu")}
            </PrimaryButton>
          </ActionFooter>
        </>
      ) : (
        <p className="flowBody catalogDetailSection">
          {isMenu ? t("해당 메뉴 정보를 찾을 수 없습니다.", "This menu is unavailable.")
            : t("해당 식당 정보를 찾을 수 없습니다.", "This restaurant is unavailable.")}
        </p>
      )}
    </main>
  );
}
