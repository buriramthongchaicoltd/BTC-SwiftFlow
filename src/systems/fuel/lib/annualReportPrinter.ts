/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface PrintAnnualProcurementOptions {
  viewMode: "overview" | "fuel" | "parts";
  year: number; // e.g. 2026
  fuelCategory?: string;
  partsCategory?: string;
  overviewSummary: {
    totalCost: number;
    fuelCost: number;
    partsCost: number;
    fuelPercentage: number;
    partsPercentage: number;
    peakMonth: { name: string; totalCost: number; fuelCost: number; partsCost: number };
    monthlyComparisonList: Array<{
      name: string;
      fuelCost: number;
      fuelQty: number;
      partsCost: number;
      partsCount: number;
      totalCost: number;
      fuelSharePct: number;
      partsSharePct: number;
    }>;
  };
  fuelData: {
    list: Array<{ name: string; qty: number; cost: number }>;
    displayUnit: string;
    totalQty: number;
    totalCost: number;
    averagePrice: number;
    productBreakdown: Array<{
      id: string;
      name: string;
      unit: string;
      qty: number;
      cost: number;
      avg: number;
    }>;
  };
  partsData: {
    list: Array<{ name: string; cost: number; count: number; percentage: number }>;
    totalCost: number;
    totalCount: number;
    peakMonth: { name: string; cost: number; count: number; percentage: number };
    categoryList: Array<{ name: string; cost: number; count: number; percentage: number }>;
    topPartsList: Array<{
      name: string;
      category: string;
      totalQty: number;
      unit: string;
      totalCost: number;
      avgPrice: number;
      mainMerchant: string;
      count: number;
    }>;
  };
}

function fmtNum(val: number | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || isNaN(val)) return "0.00";
  return Number(val).toLocaleString("th-TH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function printAnnualProcurementReport(options: PrintAnnualProcurementOptions) {
  const { viewMode, year, overviewSummary, fuelData, partsData, fuelCategory, partsCategory } = options;
  const thaiYear = year + 543;
  const printDate = new Date().toLocaleDateString("th-TH", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  let reportTitle = "";
  let reportSubtitle = "";
  let contentHtml = "";

  if (viewMode === "overview") {
    reportTitle = `รายงานสรุปยอดจัดซื้อสะสมรายปี (ภาพรวมงบจัดซื้อรวม)`;
    reportSubtitle = `เปรียบเทียบสัดส่วนงบประมาณจัดซื้อ น้ำมันเชื้อเพลิงคลังหลัก vs อะไหล่และวัสดุอุปกรณ์ ประจำปี พ.ศ. ${thaiYear} (${year})`;

    contentHtml = `
      <!-- KPI Summary Cards -->
      <div class="kpi-grid">
        <div class="kpi-card highlight-amber">
          <div class="kpi-label">งบจัดซื้อรวมทั้งหมด (Total Annual Spend)</div>
          <div class="kpi-val">${fmtNum(overviewSummary.totalCost, 2)} <span class="unit">บาท</span></div>
          <div class="kpi-sub">น้ำมัน ${fmtNum(overviewSummary.fuelPercentage, 1)}% | อะไหล่ ${fmtNum(overviewSummary.partsPercentage, 1)}%</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">งบจัดซื้อน้ำมัน & คลังหลัก (Fuel)</div>
          <div class="kpi-val">${fmtNum(overviewSummary.fuelCost, 2)} <span class="unit">บาท</span></div>
          <div class="kpi-sub">สัดส่วน ${fmtNum(overviewSummary.fuelPercentage, 1)}% ของงบรวม</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">งบจัดซื้ออะไหล่ & พัสดุ (Parts & Materials)</div>
          <div class="kpi-val">${fmtNum(overviewSummary.partsCost, 2)} <span class="unit">บาท</span></div>
          <div class="kpi-sub">สัดส่วน ${fmtNum(overviewSummary.partsPercentage, 1)}% ของงบรวม</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">เดือนที่มียอดสั่งซื้อสูงสุด (Peak Month)</div>
          <div class="kpi-val">เดือน ${overviewSummary.peakMonth.name || "-"}</div>
          <div class="kpi-sub">ยอดรวม ${fmtNum(overviewSummary.peakMonth.totalCost, 2)} บาท</div>
        </div>
      </div>

      <!-- Main Monthly Matrix Table -->
      <div class="section-title">ตารางเปรียบเทียบยอดจัดซื้อสะสมรายเดือน (Monthly Procurement Breakdown)</div>
      <table class="report-table">
        <thead>
          <tr>
            <th style="width: 45px;" class="text-center">ลำดับ</th>
            <th style="width: 90px;">เดือน</th>
            <th class="text-right">งบจัดซื้อน้ำมัน (บาท)</th>
            <th style="width: 80px;" class="text-right">สัดส่วน (%)</th>
            <th class="text-right">งบจัดซื้ออะไหล่ (บาท)</th>
            <th style="width: 80px;" class="text-right">สัดส่วน (%)</th>
            <th class="text-right">ยอดจัดซื้อรวม (บาท)</th>
            <th style="width: 90px;" class="text-right">แชร์รายปี (%)</th>
          </tr>
        </thead>
        <tbody>
          ${overviewSummary.monthlyComparisonList
            .map((m, idx) => {
              const annualShare = overviewSummary.totalCost > 0 ? (m.totalCost / overviewSummary.totalCost) * 100 : 0;
              return `
                <tr>
                  <td class="text-center">${idx + 1}</td>
                  <td><strong>${m.name} ${thaiYear}</strong></td>
                  <td class="text-right ${m.fuelCost > 0 ? "font-bold" : "text-muted"}">${fmtNum(m.fuelCost, 2)}</td>
                  <td class="text-right text-muted">${fmtNum(m.fuelSharePct, 1)}%</td>
                  <td class="text-right ${m.partsCost > 0 ? "font-bold" : "text-muted"}">${fmtNum(m.partsCost, 2)}</td>
                  <td class="text-right text-muted">${fmtNum(m.partsSharePct, 1)}%</td>
                  <td class="text-right font-bold text-primary">${fmtNum(m.totalCost, 2)}</td>
                  <td class="text-right">${fmtNum(annualShare, 1)}%</td>
                </tr>
              `;
            })
            .join("")}
        </tbody>
        <tfoot>
          <tr class="total-row">
            <td colspan="2" class="text-center font-bold">รวมทั้งสิ้นประจำปี ${thaiYear}</td>
            <td class="text-right font-bold">${fmtNum(overviewSummary.fuelCost, 2)}</td>
            <td class="text-right font-bold">${fmtNum(overviewSummary.fuelPercentage, 1)}%</td>
            <td class="text-right font-bold">${fmtNum(overviewSummary.partsCost, 2)}</td>
            <td class="text-right font-bold">${fmtNum(overviewSummary.partsPercentage, 1)}%</td>
            <td class="text-right font-bold text-primary">${fmtNum(overviewSummary.totalCost, 2)}</td>
            <td class="text-right font-bold">100.0%</td>
          </tr>
        </tfoot>
      </table>
    `;
  } else if (viewMode === "fuel") {
    const catText = fuelCategory && fuelCategory !== "ทั้งหมด (ทุกประเภทวัสดุ)" ? fuelCategory : "ทุกประเภทน้ำมันและของเหลว";
    reportTitle = `รายงานสรุปยอดจัดซื้อสะสมรายปี (จัดซื้อน้ำมัน & ถังเก็บ)`;
    reportSubtitle = `หมวดหมู่: ${catText} | ประจำปีงบประมาณ พ.ศ. ${thaiYear} (${year})`;

    contentHtml = `
      <!-- KPI Summary Cards -->
      <div class="kpi-grid">
        <div class="kpi-card highlight-amber">
          <div class="kpi-label">มูลค่าจัดซื้อน้ำมันรวมทั้งสิ้น (Total Fuel Cost)</div>
          <div class="kpi-val">${fmtNum(fuelData.totalCost, 2)} <span class="unit">บาท</span></div>
          <div class="kpi-sub">เฉลี่ยเดือนละ ${fmtNum(fuelData.totalCost / 12, 2)} บาท</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">ปริมาณรับเข้ารวมสะสม (Total Volume)</div>
          <div class="kpi-val">${fmtNum(fuelData.totalQty, 2)} <span class="unit">${fuelData.displayUnit}</span></div>
          <div class="kpi-sub">เฉลี่ยเดือนละ ${fmtNum(fuelData.totalQty / 12, 2)} ${fuelData.displayUnit}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">ราคาเฉลี่ยต่อหน่วย (Average Price/${fuelData.displayUnit})</div>
          <div class="kpi-val">${fmtNum(fuelData.averagePrice, 2)} <span class="unit">บาท/${fuelData.displayUnit}</span></div>
          <div class="kpi-sub">คำนวณจากยอดรับจริงตลอดทั้งปี</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">จำนวนถังเก็บ/คลังที่เคลื่อนไหว (Active Tanks)</div>
          <div class="kpi-val">${fuelData.productBreakdown.filter((t) => t.cost > 0).length} / ${fuelData.productBreakdown.length} <span class="unit">ถัง</span></div>
          <div class="kpi-sub">จำแนกตามคลังเก็บหลัก</div>
        </div>
      </div>

      <!-- Monthly Matrix Table -->
      <div class="section-title">1. ตารางแจกแจงการรับเข้าน้ำมันรายเดือน (Monthly Fuel Procurement Matrix)</div>
      <table class="report-table">
        <thead>
          <tr>
            <th style="width: 45px;" class="text-center">ลำดับ</th>
            <th style="width: 110px;">เดือน</th>
            <th class="text-right">ปริมาณรับเข้า (${fuelData.displayUnit})</th>
            <th class="text-right">มูลค่าจัดซื้อรวม (บาท)</th>
            <th class="text-right">ราคาเฉลี่ย/${fuelData.displayUnit} (บาท)</th>
            <th style="width: 90px;" class="text-right">สัดส่วนรายปี (%)</th>
          </tr>
        </thead>
        <tbody>
          ${fuelData.list
            .map((m, idx) => {
              const avg = m.qty > 0 ? m.cost / m.qty : 0;
              const share = fuelData.totalCost > 0 ? (m.cost / fuelData.totalCost) * 100 : 0;
              return `
                <tr>
                  <td class="text-center">${idx + 1}</td>
                  <td><strong>${m.name} ${thaiYear}</strong></td>
                  <td class="text-right ${m.qty > 0 ? "font-bold" : "text-muted"}">${fmtNum(m.qty, 2)}</td>
                  <td class="text-right ${m.cost > 0 ? "font-bold text-primary" : "text-muted"}">${fmtNum(m.cost, 2)}</td>
                  <td class="text-right">${avg > 0 ? fmtNum(avg, 2) : "-"}</td>
                  <td class="text-right">${fmtNum(share, 1)}%</td>
                </tr>
              `;
            })
            .join("")}
        </tbody>
        <tfoot>
          <tr class="total-row">
            <td colspan="2" class="text-center font-bold">รวมยอดจัดซื้อน้ำมันทั้งสิ้น ปี ${thaiYear}</td>
            <td class="text-right font-bold">${fmtNum(fuelData.totalQty, 2)} ${fuelData.displayUnit}</td>
            <td class="text-right font-bold text-primary">${fmtNum(fuelData.totalCost, 2)} บาท</td>
            <td class="text-right font-bold">${fmtNum(fuelData.averagePrice, 2)}</td>
            <td class="text-right font-bold">100.0%</td>
          </tr>
        </tfoot>
      </table>

      <!-- Tanks Breakdown Table -->
      <div class="section-title" style="margin-top: 20px;">2. ตารางสรุปยอดจัดซื้อจำแนกตามถังเก็บ/คลังสินค้า (Tank & Fuel Type Summary)</div>
      <table class="report-table">
        <thead>
          <tr>
            <th style="width: 45px;" class="text-center">ลำดับ</th>
            <th style="width: 100px;">รหัสถัง</th>
            <th>ชื่อคลัง / ถังเก็บน้ำมัน</th>
            <th class="text-right">ปริมาณรวม</th>
            <th style="width: 70px;" class="text-center">หน่วย</th>
            <th class="text-right">มูลค่ารวม (บาท)</th>
            <th class="text-right">ราคาเฉลี่ย/หน่วย</th>
            <th style="width: 90px;" class="text-right">สัดส่วน (%)</th>
          </tr>
        </thead>
        <tbody>
          ${fuelData.productBreakdown
            .map((t, idx) => {
              const share = fuelData.totalCost > 0 ? (t.cost / fuelData.totalCost) * 100 : 0;
              return `
                <tr>
                  <td class="text-center">${idx + 1}</td>
                  <td><code>${t.id}</code></td>
                  <td><strong>${t.name}</strong></td>
                  <td class="text-right ${t.qty > 0 ? "font-bold" : "text-muted"}">${fmtNum(t.qty, 2)}</td>
                  <td class="text-center text-muted">${t.unit}</td>
                  <td class="text-right ${t.cost > 0 ? "font-bold text-primary" : "text-muted"}">${fmtNum(t.cost, 2)}</td>
                  <td class="text-right">${t.avg > 0 ? fmtNum(t.avg, 2) : "-"}</td>
                  <td class="text-right font-bold">${fmtNum(share, 1)}%</td>
                </tr>
              `;
            })
            .join("")}
        </tbody>
        <tfoot>
          <tr class="total-row">
            <td colspan="3" class="text-center font-bold">รวมทุกคลัง/ถังเก็บ</td>
            <td class="text-right font-bold">${fmtNum(fuelData.totalQty, 2)}</td>
            <td class="text-center font-bold">${fuelData.displayUnit}</td>
            <td class="text-right font-bold text-primary">${fmtNum(fuelData.totalCost, 2)}</td>
            <td class="text-right font-bold">${fmtNum(fuelData.averagePrice, 2)}</td>
            <td class="text-right font-bold">100.0%</td>
          </tr>
        </tfoot>
      </table>
    `;
  } else {
    const catText = partsCategory && partsCategory !== "all" ? partsCategory : "ทุกหมวดหมู่อะไหล่ & วัสดุอุปกรณ์";
    reportTitle = `รายงานสรุปยอดจัดซื้อสะสมรายปี (จัดซื้ออะไหล่ & วัสดุอุปกรณ์)`;
    reportSubtitle = `หมวดหมู่: ${catText} | ประจำปีงบประมาณ พ.ศ. ${thaiYear} (${year})`;

    contentHtml = `
      <!-- KPI Summary Cards -->
      <div class="kpi-grid">
        <div class="kpi-card highlight-indigo">
          <div class="kpi-label">งบจัดซื้ออะไหล่ & วัสดุรวมทั้งสิ้น (Total Spend)</div>
          <div class="kpi-val">${fmtNum(partsData.totalCost, 2)} <span class="unit">บาท</span></div>
          <div class="kpi-sub">เฉลี่ยเดือนละ ${fmtNum(partsData.totalCost / 12, 2)} บาท</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">จำนวนครั้ง/บิลที่จัดซื้อ (Total Receipts)</div>
          <div class="kpi-val">${fmtNum(partsData.totalCount, 0)} <span class="unit">รายการ</span></div>
          <div class="kpi-sub">เฉลี่ยเดือนละ ${fmtNum(partsData.totalCount / 12, 1)} รายการ</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">หมวดหมู่อะไหล่ที่จัดซื้อ (Categories)</div>
          <div class="kpi-val">${partsData.categoryList.length} <span class="unit">หมวด</span></div>
          <div class="kpi-sub">จำแนกตามประเภทพัสดุ</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">เดือนที่มียอดสั่งซื้อสูงสุด (Peak Month)</div>
          <div class="kpi-val">เดือน ${partsData.peakMonth.name || "-"}</div>
          <div class="kpi-sub">ยอดสั่งซื้อ ${fmtNum(partsData.peakMonth.cost, 2)} บาท (${fmtNum(partsData.peakMonth.percentage, 1)}%)</div>
        </div>
      </div>

      <!-- Monthly Matrix Table -->
      <div class="section-title">1. ตารางแจกแจงการจัดซื้ออะไหล่รายเดือน (Monthly Parts Procurement Matrix)</div>
      <table class="report-table">
        <thead>
          <tr>
            <th style="width: 45px;" class="text-center">ลำดับ</th>
            <th style="width: 120px;">เดือน</th>
            <th class="text-right">จำนวนครั้ง/บิล</th>
            <th class="text-right">มูลค่าจัดซื้อรวม (บาท)</th>
            <th style="width: 100px;" class="text-right">สัดส่วนรายปี (%)</th>
          </tr>
        </thead>
        <tbody>
          ${partsData.list
            .map((m, idx) => `
              <tr>
                <td class="text-center">${idx + 1}</td>
                <td><strong>${m.name} ${thaiYear}</strong></td>
                <td class="text-right">${fmtNum(m.count, 0)}</td>
                <td class="text-right ${m.cost > 0 ? "font-bold text-primary" : "text-muted"}">${fmtNum(m.cost, 2)}</td>
                <td class="text-right font-bold">${fmtNum(m.percentage, 1)}%</td>
              </tr>
            `)
            .join("")}
        </tbody>
        <tfoot>
          <tr class="total-row">
            <td colspan="2" class="text-center font-bold">รวมยอดจัดซื้ออะไหล่ทั้งสิ้น ปี ${thaiYear}</td>
            <td class="text-right font-bold">${fmtNum(partsData.totalCount, 0)} รายการ</td>
            <td class="text-right font-bold text-primary">${fmtNum(partsData.totalCost, 2)} บาท</td>
            <td class="text-right font-bold">100.0%</td>
          </tr>
        </tfoot>
      </table>

      <!-- Categories Summary Table -->
      <div class="section-title" style="margin-top: 20px;">2. ตารางสรุปยอดจัดซื้อจำแนกตามหมวดหมู่อะไหล่ (Parts Category Breakdown)</div>
      <table class="report-table">
        <thead>
          <tr>
            <th style="width: 45px;" class="text-center">ลำดับ</th>
            <th>หมวดหมู่พัสดุ / อะไหล่</th>
            <th class="text-right">จำนวนรายการ</th>
            <th class="text-right">ยอดจัดซื้อรวม (บาท)</th>
            <th style="width: 100px;" class="text-right">สัดส่วน (%)</th>
          </tr>
        </thead>
        <tbody>
          ${partsData.categoryList
            .map((c, idx) => `
              <tr>
                <td class="text-center">${idx + 1}</td>
                <td><strong>${c.name}</strong></td>
                <td class="text-right">${fmtNum(c.count, 0)}</td>
                <td class="text-right font-bold text-primary">${fmtNum(c.cost, 2)}</td>
                <td class="text-right font-bold">${fmtNum(c.percentage, 1)}%</td>
              </tr>
            `)
            .join("")}
        </tbody>
        <tfoot>
          <tr class="total-row">
            <td colspan="2" class="text-center font-bold">รวมทุกหมวดหมู่อะไหล่</td>
            <td class="text-right font-bold">${fmtNum(partsData.totalCount, 0)}</td>
            <td class="text-right font-bold text-primary">${fmtNum(partsData.totalCost, 2)}</td>
            <td class="text-right font-bold">100.0%</td>
          </tr>
        </tfoot>
      </table>

      <!-- Top 10 High-Value Parts -->
      ${
        partsData.topPartsList.length > 0
          ? `
        <div class="section-title" style="margin-top: 20px;">3. รายการอะไหล่และอุปกรณ์ที่มียอดจัดซื้อสูงสุด (Top High-Value Parts)</div>
        <table class="report-table">
          <thead>
            <tr>
              <th style="width: 45px;" class="text-center">ลำดับ</th>
              <th>ชื่อรายการอะไหล่ / พัสดุ</th>
              <th>หมวดหมู่</th>
              <th class="text-right">จำนวนรวม</th>
              <th class="text-right">ยอดเงินรวม (บาท)</th>
              <th>ร้านค้าหลัก</th>
            </tr>
          </thead>
          <tbody>
            ${partsData.topPartsList
              .slice(0, 15)
              .map((p, idx) => `
                <tr>
                  <td class="text-center">${idx + 1}</td>
                  <td><strong>${p.name}</strong></td>
                  <td class="text-muted">${p.category}</td>
                  <td class="text-right">${fmtNum(p.totalQty, 0)} ${p.unit || "ชิ้น"}</td>
                  <td class="text-right font-bold text-primary">${fmtNum(p.totalCost, 2)}</td>
                  <td>${p.mainMerchant || "-"}</td>
                </tr>
              `)
              .join("")}
          </tbody>
        </table>
      `
          : ""
      }
    `;
  }

  // Open the printable document window
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    alert("กรุณาอนุญาตให้เบราว์เซอร์เปิดหน้าต่าง Popup เพื่อพิมพ์รายงาน PDF");
    return;
  }

  const htmlDoc = `
<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <title>${reportTitle} - ประจำปี ${thaiYear}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@300;400;500;600;700;800&family=Prompt:wght@400;600;700&display=swap" rel="stylesheet">
  <style>
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 24px;
      font-family: 'Sarabun', 'TH Sarabun New', sans-serif;
      font-size: 13px;
      color: #0f172a;
      background-color: #f1f5f9;
      line-height: 1.5;
    }
    .paper-container {
      max-width: 1100px;
      margin: 0 auto;
      background: #ffffff;
      padding: 32px 40px;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1);
      border-radius: 8px;
    }
    .header-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #0f172a;
      color: #ffffff;
      padding: 12px 24px;
      margin: -24px -24px 24px -24px;
      position: sticky;
      top: 0;
      z-index: 100;
      box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
    }
    .header-bar h1 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .btn-group {
      display: flex;
      gap: 10px;
    }
    .print-btn {
      background: linear-gradient(135deg, #2563eb, #1d4ed8);
      color: #ffffff;
      border: none;
      padding: 8px 18px;
      border-radius: 6px;
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 6px;
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
      transition: all 0.2s;
    }
    .print-btn:hover {
      background: #1e40af;
      transform: translateY(-1px);
    }
    .close-btn {
      background: #334155;
      color: #ffffff;
      border: none;
      padding: 8px 14px;
      border-radius: 6px;
      font-size: 13px;
      cursor: pointer;
      font-weight: 600;
    }
    .close-btn:hover {
      background: #475569;
    }
    .org-header {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 14px;
      margin-bottom: 20px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }
    .org-title {
      font-size: 12px;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .report-main-title {
      font-size: 20px;
      font-weight: 800;
      color: #0f172a;
      margin: 4px 0 2px 0;
      font-family: 'Prompt', 'Sarabun', sans-serif;
    }
    .report-sub-title {
      font-size: 12px;
      color: #475569;
      font-weight: 500;
    }
    .report-meta {
      text-align: right;
      font-size: 11px;
      color: #64748b;
      line-height: 1.4;
    }
    .report-meta strong {
      color: #0f172a;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-bottom: 24px;
    }
    .kpi-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 12px 14px;
    }
    .kpi-card.highlight-amber {
      background: #fffbeb;
      border-color: #fde68a;
    }
    .kpi-card.highlight-indigo {
      background: #eef2ff;
      border-color: #c7d2fe;
    }
    .kpi-label {
      font-size: 11px;
      font-weight: 600;
      color: #64748b;
      margin-bottom: 4px;
    }
    .kpi-card.highlight-amber .kpi-label {
      color: #92400e;
    }
    .kpi-card.highlight-indigo .kpi-label {
      color: #3730a3;
    }
    .kpi-val {
      font-size: 18px;
      font-weight: 800;
      color: #0f172a;
      font-family: 'Prompt', sans-serif;
    }
    .kpi-val .unit {
      font-size: 11px;
      font-weight: 500;
      color: #64748b;
    }
    .kpi-sub {
      font-size: 10px;
      color: #64748b;
      margin-top: 2px;
    }
    .section-title {
      font-size: 13px;
      font-weight: 700;
      color: #1e293b;
      margin: 16px 0 8px 0;
      padding-left: 8px;
      border-left: 3px solid #2563eb;
    }
    .report-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 20px;
      font-size: 11.5px;
    }
    .report-table th {
      background: #f1f5f9;
      color: #1e293b;
      font-weight: 700;
      text-align: left;
      padding: 7px 10px;
      border: 1px solid #cbd5e1;
      font-size: 11px;
    }
    .report-table td {
      padding: 6px 10px;
      border: 1px solid #e2e8f0;
      color: #334155;
    }
    .report-table tbody tr:nth-child(even) {
      background-color: #f8fafc;
    }
    .report-table tfoot .total-row td {
      background: #f1f5f9;
      border-top: 2px solid #94a3b8;
      border-bottom: 2px solid #94a3b8;
      font-weight: 700;
      color: #0f172a;
      padding: 8px 10px;
    }
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .font-bold { font-weight: 700; }
    .text-muted { color: #94a3b8; }
    .text-primary { color: #1d4ed8; }
    code {
      font-family: monospace;
      background: #f1f5f9;
      padding: 1px 4px;
      border-radius: 3px;
      font-size: 11px;
      color: #0f172a;
    }
    .signatures-section {
      margin-top: 36px;
      padding-top: 20px;
      border-top: 1px solid #e2e8f0;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 20px;
      page-break-inside: avoid;
    }
    .sig-box {
      text-align: center;
      font-size: 11px;
      color: #475569;
    }
    .sig-line {
      margin-top: 45px;
      border-bottom: 1px dotted #94a3b8;
      margin-bottom: 6px;
    }
    .sig-title {
      font-weight: 600;
      color: #1e293b;
    }
    .footer-note {
      margin-top: 24px;
      text-align: center;
      font-size: 10px;
      color: #94a3b8;
      border-top: 1px solid #f1f5f9;
      padding-top: 10px;
    }

    @media print {
      body {
        background: #ffffff !important;
        padding: 0 !important;
      }
      .paper-container {
        box-shadow: none !important;
        padding: 0 !important;
        max-width: 100% !important;
      }
      .no-print {
        display: none !important;
      }
      @page {
        size: A4 landscape;
        margin: 12mm 10mm;
      }
      .report-table {
        page-break-inside: auto;
      }
      .report-table tr {
        page-break-inside: avoid;
        page-break-after: auto;
      }
      .kpi-grid, .signatures-section {
        page-break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  <div class="header-bar no-print">
    <h1>📄 พรีวิวเอกสารรายงาน PDF (Vector Quality คมชัดสูง)</h1>
    <div class="btn-group">
      <button class="print-btn" onclick="window.print()">🖨️ พิมพ์ / บันทึกเป็น PDF</button>
      <button class="close-btn" onclick="window.close()">ปิด</button>
    </div>
  </div>

  <div class="paper-container">
    <div class="org-header">
      <div>
        <div class="org-title">ระบบบริหารจัดการน้ำมันเชื้อเพลิงและพัสดุอะไหล่ (SDMS Fuel & Stock Management)</div>
        <div class="report-main-title">${reportTitle}</div>
        <div class="report-sub-title">${reportSubtitle}</div>
      </div>
      <div class="report-meta">
        <div><strong>วันที่พิมพ์:</strong> ${printDate}</div>
        <div><strong>สถานะเอกสาร:</strong> รายงานสรุปทางการ (Official Report)</div>
        <div><strong>ปีงบประมาณ:</strong> พ.ศ. ${thaiYear}</div>
      </div>
    </div>

    ${contentHtml}

    <!-- Signatures -->
    <div class="signatures-section">
      <div class="sig-box">
        <div class="sig-line"></div>
        <div class="sig-title">ผู้จัดทำรายงาน</div>
        <div>(เจ้าหน้าที่พัสดุและคลังสินค้า)</div>
        <div style="margin-top: 4px; font-size: 10px;">วันที่: ....../....../......</div>
      </div>
      <div class="sig-box">
        <div class="sig-line"></div>
        <div class="sig-title">ผู้ตรวจสอบ</div>
        <div>(หัวหน้าแผนกจัดซื้อ / พัสดุ)</div>
        <div style="margin-top: 4px; font-size: 10px;">วันที่: ....../....../......</div>
      </div>
      <div class="sig-box">
        <div class="sig-line"></div>
        <div class="sig-title">ผู้อนุมัติ</div>
        <div>(ผู้จัดการโครงการ / ผู้บริหาร)</div>
        <div style="margin-top: 4px; font-size: 10px;">วันที่: ....../....../......</div>
      </div>
    </div>

    <div class="footer-note">
      เอกสารนี้สร้างจากระบบ SDMS Fuel & Stock Management เมื่อวันที่ ${printDate} | ใช้เพื่อการตรวจสอบและบริหารจัดการภายในองค์กรเท่านั้น
    </div>
  </div>

  <script>
    // Auto-invoke print dialog when loaded
    window.addEventListener('load', function() {
      setTimeout(function() {
        window.print();
      }, 500);
    });
  </script>
</body>
</html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlDoc);
  printWindow.document.close();
}
