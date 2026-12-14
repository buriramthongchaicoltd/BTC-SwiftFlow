import React, { useState, useMemo } from "react";
import {
  Truck,
  Fuel,
  Gauge,
  Wrench,
  CheckCircle2,
  Clock,
  PieChart as PieChartIcon,
  BarChart2,
  ChevronRight,
  TrendingUp,
  Building2,
  ArrowUpRight,
  Sparkles,
} from "lucide-react";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from "recharts";
import { AggregatedMachine, FleetKPIs, ProjectMachinerySummary, formatNumber, PALETTE } from "./machineryTypes";

interface MachineryFleetOverviewProps {
  machinery: AggregatedMachine[];
  fleetKPIs: FleetKPIs;
  projectSummary: ProjectMachinerySummary[];
  onSelectMachine: (plate: string) => void;
}

export const MachineryFleetOverview: React.FC<MachineryFleetOverviewProps> = ({
  machinery,
  fleetKPIs,
  projectSummary,
  onSelectMachine,
}) => {
  const [chartMetric, setChartMetric] = useState<"cost" | "qty">("cost");
  const [chartViewType, setChartViewType] = useState<"donut" | "bar">("donut");

  // Chart Data: Top 8 machines + Others
  const chartData = useMemo(() => {
    const sorted = [...machinery].sort((a, b) => {
      const valA = chartMetric === "cost" ? a.totalFuelCost : a.totalFuelLiters;
      const valB = chartMetric === "cost" ? b.totalFuelCost : b.totalFuelLiters;
      return valB - valA;
    });

    const top8 = sorted.slice(0, 8);
    const others = sorted.slice(8);

    const result = top8.map((m, idx) => ({
      name: m.plate,
      value: chartMetric === "cost" ? m.totalFuelCost : m.totalFuelLiters,
      vehicleType: m.vehicleType,
      color: PALETTE[idx % PALETTE.length],
      status: m.realTimeStatus,
    }));

    const othersTotal = others.reduce(
      (sum, m) => sum + (chartMetric === "cost" ? m.totalFuelCost : m.totalFuelLiters),
      0
    );

    if (othersTotal > 0) {
      result.push({
        name: "อื่นๆ (" + others.length + " คัน)",
        value: othersTotal,
        vehicleType: "เครื่องจักรอื่นๆ",
        color: "#94a3b8",
        status: "พร้อมใช้งาน",
      });
    }

    const totalVal = result.reduce((sum, item) => sum + item.value, 0);

    return { result, totalVal };
  }, [machinery, chartMetric]);

  return (
    <div className="space-y-6">
      {/* 1. Header Banner */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/60 flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              <span>ภาพรวมกองรถ (Fleet Overview)</span>
            </span>
            <span className="text-xs text-slate-400 font-medium">| ค่าเริ่มต้น</span>
          </div>
          <h3 className="text-lg font-black text-slate-900 mt-1 flex items-center gap-2">
            <Truck className="w-5 h-5 text-emerald-600" />
            <span>ภาพรวมเครื่องจักรและกองรถทั้งหมด</span>
          </h3>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            สรุปสถานะความพร้อม อัตราสิ้นเปลือง และสัดส่วนการใช้น้ำมันของเครื่องจักรทุกคันในระบบ
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-900 border border-emerald-200/80 rounded-xl text-xs font-bold shrink-0 shadow-2xs">
          <span>👈 คลิกเลือกเครื่องจักรทางซ้ายเพื่อดูเจาะลึก</span>
        </div>
      </div>

      {/* 2. 4 Core Fleet KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: เครื่องจักรทั้งหมด */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">จำนวนเครื่องจักรทั้งหมด</span>
            <div className="p-2 bg-slate-100 text-slate-700 rounded-xl">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline space-x-1.5">
              <span className="text-2xl font-black text-slate-900">{fleetKPIs.totalCount}</span>
              <span className="text-xs text-slate-500 font-medium">คัน</span>
            </div>
            <div className="flex items-center gap-1.5 mt-2 flex-wrap text-[10.5px] font-bold">
              <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded">
                พร้อม {fleetKPIs.readyCount}
              </span>
              <span className="bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded">
                ซ่อม {fleetKPIs.repairCount}
              </span>
              <span className="bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded">
                ย้าย {fleetKPIs.relocateCount}
              </span>
            </div>
          </div>
        </div>

        {/* KPI 2: รวมค่าน้ำมันสะสม */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">ยอดค่าน้ำมันสะสม</span>
            <div className="p-2 bg-emerald-50 text-emerald-700 rounded-xl">
              <Fuel className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline space-x-1">
              <span className="text-xs font-bold text-emerald-700">฿</span>
              <span className="text-2xl font-black font-mono text-emerald-700">
                {formatNumber(fleetKPIs.totalFuelCost, 0)}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-medium mt-1">
              เฉลี่ย ฿
              {formatNumber(
                fleetKPIs.activeMachinesCount > 0
                  ? fleetKPIs.totalFuelCost / fleetKPIs.activeMachinesCount
                  : 0,
                0
              )}{" "}
              / คัน
            </p>
          </div>
        </div>

        {/* KPI 3: ปริมาณน้ำมันเบิกใช้ */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">ปริมาณน้ำมันเบิกใช้</span>
            <div className="p-2 bg-blue-50 text-blue-700 rounded-xl">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline space-x-1.5">
              <span className="text-2xl font-black font-mono text-slate-900">
                {formatNumber(fleetKPIs.totalFuelLiters, 0)}
              </span>
              <span className="text-xs text-slate-500 font-medium">ลิตร</span>
            </div>
            <p className="text-[11px] text-slate-500 font-medium mt-1">
              บันทึกเบิกจ่ายรวม <strong className="text-slate-800">{fleetKPIs.totalRefillTrans}</strong> ครั้ง
            </p>
          </div>
        </div>

        {/* KPI 4: ประสิทธิภาพและงานซ่อมบำรุง */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">ประสิทธิภาพ & งานซ่อม</span>
            <div className="p-2 bg-amber-50 text-amber-800 rounded-xl">
              <Gauge className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline space-x-1.5">
              <span className="text-2xl font-black font-mono text-slate-900">
                {fleetKPIs.fleetAvgKmPerLiter ? fleetKPIs.fleetAvgKmPerLiter.toFixed(2) : "-"}
              </span>
              <span className="text-xs text-slate-500 font-medium">KM/L เฉลี่ย</span>
            </div>
            <p className="text-[11px] text-slate-500 font-medium mt-1">
              งานซ่อมบำรุง <strong className="text-amber-800">{fleetKPIs.totalRepairTickets}</strong> ใบ (฿
              {formatNumber(fleetKPIs.totalRepairCost, 0)})
            </p>
          </div>
        </div>
      </div>

      {/* 3. Fuel Consumption Proportion Chart */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <PieChartIcon className="w-4 h-4 text-emerald-600" />
              <span>สัดส่วนการใช้น้ำมันรายเครื่องจักร (Top Machines)</span>
            </h4>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5">
              คลิกที่ชื่อเครื่องจักรในตารางหรือแผนภูมิเพื่อเลือกดูข้อมูลเจาะลึกทันที
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Metric Switcher: บาท vs ลิตร */}
            <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200 text-xs font-bold">
              <button
                onClick={() => setChartMetric("cost")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  chartMetric === "cost"
                    ? "bg-white text-emerald-800 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                มูลค่า (บาท)
              </button>
              <button
                onClick={() => setChartMetric("qty")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  chartMetric === "qty"
                    ? "bg-white text-emerald-800 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                ปริมาณ (ลิตร)
              </button>
            </div>

            {/* View Switcher: Donut vs Bar */}
            <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200 text-xs font-bold">
              <button
                onClick={() => setChartViewType("donut")}
                className={`p-1 rounded-md transition cursor-pointer ${
                  chartViewType === "donut"
                    ? "bg-white text-emerald-800 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                title="แผนภูมิวงกลม"
              >
                <PieChartIcon className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setChartViewType("bar")}
                className={`p-1 rounded-md transition cursor-pointer ${
                  chartViewType === "bar"
                    ? "bg-white text-emerald-800 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                title="แผนภูมิแท่ง"
              >
                <BarChart2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Chart + Top Items Breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Chart Left */}
          <div className="md:col-span-5 flex flex-col items-center justify-center relative min-h-[260px]">
            <div className="w-full h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={chartData.result}
                    cx="50%"
                    cy="50%"
                    innerRadius={65}
                    outerRadius={95}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {chartData.result.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: any) => [
                      chartMetric === "cost"
                        ? `฿${formatNumber(Number(val) || 0, 0)}`
                        : `${formatNumber(Number(val) || 0, 0)} ลิตร`,
                      chartMetric === "cost" ? "มูลค่ารวม" : "ปริมาณน้ำมัน",
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            {/* Inner Center Label */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-[11px] font-bold text-slate-400">
                {chartMetric === "cost" ? "ยอดรวมทั้งสิ้น" : "ปริมาณรวม"}
              </span>
              <span className="text-base font-black font-mono text-slate-900">
                {chartMetric === "cost"
                  ? `฿${formatNumber(chartData.totalVal, 0)}`
                  : `${formatNumber(chartData.totalVal, 0)} ลิตร`}
              </span>
            </div>
          </div>

          {/* Breakdown Legend Right */}
          <div className="md:col-span-7 space-y-2">
            <span className="text-xs font-bold text-slate-700 block mb-1">
              อันดับเครื่องจักรที่ใช้น้ำมันสูงสุด (คลิกเพื่อเลือกดูรายคัน):
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[250px] overflow-y-auto pr-1">
              {chartData.result.map((item, idx) => {
                const percent = chartData.totalVal > 0 ? (item.value / chartData.totalVal) * 100 : 0;
                const isOther = item.name.startsWith("อื่นๆ");

                return (
                  <div
                    key={`chart-item-${idx}`}
                    onClick={() => {
                      if (!isOther) {
                        onSelectMachine(item.name);
                      }
                    }}
                    className={`p-2.5 rounded-xl border border-slate-100 flex items-center justify-between transition ${
                      !isOther
                        ? "hover:bg-emerald-50/60 hover:border-emerald-200 cursor-pointer group"
                        : "bg-slate-50/50 cursor-default"
                    }`}
                  >
                    <div className="flex items-center space-x-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <div className="min-w-0">
                        <span className="text-xs font-black text-slate-800 group-hover:text-emerald-700 transition block truncate">
                          {item.name}
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium block truncate">
                          {item.vehicleType}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-xs font-mono font-bold text-slate-900 block">
                        {chartMetric === "cost"
                          ? `฿${formatNumber(item.value, 0)}`
                          : `${formatNumber(item.value, 0)} ล.`}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium block">
                        {percent.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Fleet Distribution by Project */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-emerald-600" />
              <span>การกระจายตัวเครื่องจักรตามโครงการ (Machinery by Project)</span>
            </h4>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5">
              จำนวนเครื่องจักรและค่าใช้จ่ายเชื้อเพลิงประจำแต่ละไซต์งาน
            </p>
          </div>
          <span className="text-xs font-bold text-slate-500">
            {projectSummary.length} โครงการ
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 text-[11px] font-bold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">ชื่อโครงการ / ไซต์งาน</th>
                <th className="px-3 py-2.5 text-center">จำนวนเครื่องจักร</th>
                <th className="px-3 py-2.5 text-center">สถานะ (พร้อม / ซ่อม / ย้าย)</th>
                <th className="px-3 py-2.5 text-right">ปริมาณน้ำมัน (ลิตร)</th>
                <th className="px-3 py-2.5 text-right">ค่าน้ำมันรวม (บาท)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
              {projectSummary.map((p, idx) => (
                <tr key={`proj-${idx}`} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 font-bold text-slate-900 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{p.name}</span>
                  </td>
                  <td className="px-3 py-2.5 text-center font-bold font-mono">
                    {p.machineCount} คัน
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <div className="inline-flex items-center gap-1 text-[10px] font-bold">
                      <span className="bg-emerald-50 text-emerald-700 px-1.5 py-0.2 rounded border border-emerald-200">
                        พร้อม {p.readyCount}
                      </span>
                      {p.repairCount > 0 && (
                        <span className="bg-amber-50 text-amber-800 px-1.5 py-0.2 rounded border border-amber-200">
                          ซ่อม {p.repairCount}
                        </span>
                      )}
                      {p.relocateCount > 0 && (
                        <span className="bg-blue-50 text-blue-700 px-1.5 py-0.2 rounded border border-blue-200">
                          ย้าย {p.relocateCount}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-800">
                    {formatNumber(p.fuelLiters, 0)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-black text-emerald-700">
                    ฿{formatNumber(p.fuelCost, 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
