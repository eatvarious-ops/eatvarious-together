import React from "react";
import { useApp } from "./common";

export const meatKinds = ["pork", "beef", "chicken", "other"];

export default function MeatInput({ value, onChange }) {
  const { t } = useApp();
  return (
    <div className="reportMeatNote">
      <label>
        <input type="checkbox" checked={value} onChange={(event) => onChange(event.target.checked)} />
        {t("고기가 들어갔지만 종류는 몰라요", "Contains meat, but the type is unknown")}
      </label>
      {value && <p>{t("고기 종류가 확인되지 않았다는 내용을 제보 메모에 남겨요.",
        "The unspecified meat type is included in your report notes.")}</p>}
    </div>
  );
}
