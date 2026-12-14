/**
 * Utility to format dates cleanly for Thai display across BTC SDMS.
 */

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
];

export function formatThaiDate(dateStr: string | null | undefined, showTime = false): string {
  if (!dateStr || String(dateStr).trim() === "" || dateStr === "-") return "-";

  try {
    let clean = String(dateStr).trim();
    let timeSuffix = "";

    if (clean.includes("T")) {
      const [datePart, timePart] = clean.split("T");
      clean = datePart;
      if (timePart && showTime) {
        const timeClean = timePart.replace("Z", "").split(".")[0];
        const timeSegments = timeClean.split(":");
        if (timeSegments.length >= 2) {
          timeSuffix = ` ${timeSegments[0]}:${timeSegments[1]} น.`;
        }
      }
    }

    const parts = clean.split(/[-/]/);
    if (parts.length === 3) {
      let [p1, p2, p3] = parts;
      let day = 1;
      let month = 1;
      let year = 2026;

      if (p1.length === 4) {
        year = parseInt(p1, 10);
        month = parseInt(p2, 10);
        day = parseInt(p3, 10);
      } else if (p3.length === 4) {
        day = parseInt(p1, 10);
        month = parseInt(p2, 10);
        year = parseInt(p3, 10);
      } else {
        return clean;
      }

      let ceYear = year;
      if (ceYear > 2400) {
        ceYear -= 543;
      }

      const d = new Date(ceYear, month - 1, day);
      if (!isNaN(d.getTime())) {
        const dNum = d.getDate();
        const mStr = THAI_MONTHS_SHORT[d.getMonth()];
        const beYear = d.getFullYear() + 543;
        return `${dNum} ${mStr} ${beYear}${timeSuffix}`;
      }
    }

    return clean;
  } catch (e) {
    return String(dateStr);
  }
}
