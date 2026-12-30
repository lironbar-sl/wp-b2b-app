export interface Courier {
  name: string;
  phone: string; // E.164 format: +972XXXXXXXXX
}

// השליחים מוגדרים במשתני סביבה ב-Vercel: COURIER_1_PHONE (+972…) ו-COURIER_1_NAME, וכן 2, 3…
// שליח בלי מספר לא נכלל — כך הודעות לא יוצאות למספרים מומצאים.
const DEFAULT_NAMES = ['שליח 1', 'שליח 2', 'שליח 3', 'שליח 4', 'שליח 5'];

export const COURIERS: Courier[] = DEFAULT_NAMES.flatMap((fallbackName, i) => {
  const phone = process.env[`COURIER_${i + 1}_PHONE`]?.trim();
  if (!phone) return [];
  return [{ name: process.env[`COURIER_${i + 1}_NAME`]?.trim() || fallbackName, phone }];
});

export const WAREHOUSE_ADDRESS = 'נחלת בנימין 65, תל אביב';
export const BASE_ETA_MINUTES = 28; // זמן בסיס מהמחסן עד אזור תל אביב
export const ETA_BUFFER_MINUTES = 12; // מקדם ביטחון שמוצג ללקוח

// מה שהלקוח רואה כזמן אספקה בעגלה ובהזמנה (שליח עד הדלת, לא ימי עסקים)
export const DELIVERY_ESTIMATE_LABEL = '30–60 דקות מאישור השליח';
