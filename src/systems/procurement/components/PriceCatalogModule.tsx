import React, { useMemo, useState } from 'react';
import { FileUp, Plus, X } from 'lucide-react';
import {
  ConcretePriceEntry,
  ContractorPriceEntry,
  FreightPriceEntry,
  FreightWeightBasis,
  PartnerMasterEntry,
  PartnerRole,
  StonePriceEntry,
  StonePricingMode,
  UserRole,
} from '../types/procurement';
import {
  formatCurrency,
  formatFreightWeightBasis,
  formatNumber,
  formatThaiDate,
  getTodayIso,
  round2,
} from '../utils/formatters';
import {
  PRICE_CSV_SAMPLES,
  parseConcretePricesCsv,
  parseContractorPricesCsv,
  parseFreightPricesCsv,
  parseStonePricesCsv,
} from '../utils/csvImportUtils';
import { PartnerSelectControl } from './PartnerSelectControl';
import { CsvImportModal, CsvImportModeOption } from './CsvImportModal';

interface PriceCatalogModuleProps {
  projectId: string;
  role: UserRole;
  isReadOnly?: boolean;
  partners?: PartnerMasterEntry[];
  onQuickAddPartner?: (payload: {
    name: string;
    roles: PartnerRole[];
    creditDays?: number;
    source: 'MASTER' | 'SITE_QUICK';
  }) => void;
  concretePrices: ConcretePriceEntry[];
  contractorPrices: ContractorPriceEntry[];
  freightPrices: FreightPriceEntry[];
  stonePrices: StonePriceEntry[];
  onAddConcretePrice: (entry: Omit<ConcretePriceEntry, 'id' | 'createdAt'>) => void;
  onAddContractorPrice: (entry: Omit<ContractorPriceEntry, 'id' | 'createdAt'>) => void;
  onAddFreightPrice: (entry: Omit<FreightPriceEntry, 'id' | 'createdAt'>) => void;
  onAddStonePrice: (entry: Omit<StonePriceEntry, 'id' | 'createdAt'>) => void;
  onImportConcretePrices?: (entries: Omit<ConcretePriceEntry, 'id' | 'createdAt'>[]) => void;
  onImportContractorPrices?: (entries: Omit<ContractorPriceEntry, 'id' | 'createdAt'>[]) => void;
  onImportFreightPrices?: (entries: Omit<FreightPriceEntry, 'id' | 'createdAt'>[]) => void;
  onImportStonePrices?: (entries: Omit<StonePriceEntry, 'id' | 'createdAt'>[]) => void;
}

export const PriceCatalogModule: React.FC<PriceCatalogModuleProps> = ({
  projectId,
  role,
  isReadOnly = false,
  partners = [],
  onQuickAddPartner,
  concretePrices,
  contractorPrices,
  freightPrices,
  stonePrices,
  onAddConcretePrice,
  onAddContractorPrice,
  onAddFreightPrice,
  onAddStonePrice,
  onImportConcretePrices,
  onImportContractorPrices,
  onImportFreightPrices,
  onImportStonePrices,
}) => {
  const [tab, setTab] = useState<'concrete' | 'contractor' | 'stone' | 'freight'>('concrete');
  const [showModal, setShowModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  const [strength, setStrength] = useState('240 KSC');
  const [productCode, setProductCode] = useState('');
  const [unit] = useState('คิว');
  const [itemName, setItemName] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(getTodayIso());
  const [priceValue, setPriceValue] = useState('');

  // Freight-specific modal state
  const [freightRoute, setFreightRoute] = useState('');
  const [freightDistanceKm, setFreightDistanceKm] = useState('');
  const [freightWeightBasis, setFreightWeightBasis] = useState<FreightWeightBasis>('DO_BILL');

  // Stone-specific modal state
  const [stoneTypeInput, setStoneTypeInput] = useState('');
  const [stoneUnitInput, setStoneUnitInput] = useState('ตัน');
  const [stonePricingMode, setStonePricingMode] = useState<StonePricingMode>('EX_QUARRY');
  const [stoneRouteInput, setStoneRouteInput] = useState('');

  const [error, setError] = useState('');

  const openAddModal = () => {
    setError('');
    setCounterparty('');
    setProductCode('');
    setItemName('');
    setPriceValue('');
    setFreightRoute('');
    setFreightDistanceKm('');
    setFreightWeightBasis('DO_BILL');
    setStoneTypeInput('');
    setStoneUnitInput('ตัน');
    setStonePricingMode('EX_QUARRY');
    setStoneRouteInput('');
    setEffectiveDate(getTodayIso());
    setShowModal(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (tab === 'freight') {
      const cleanRoute = freightRoute.trim();
      const distNum = Number(freightDistanceKm);
      const isIncluded = freightWeightBasis === 'INCLUDED_IN_MATERIAL';
      const rateNum = isIncluded ? 0 : Number(priceValue);

      if (!cleanRoute || !effectiveDate) {
        setError('กรุณาระบุเส้นทางและวันที่เริ่มใช้ราคา');
        return;
      }
      if (!Number.isFinite(distNum) || distNum <= 0) {
        setError('กรุณาระบุระยะทาง (กม.) มากกว่า 0');
        return;
      }
      if (!isIncluded && (!Number.isFinite(rateNum) || rateNum <= 0)) {
        setError('กรุณาระบุอัตราบาทต่อตันมากกว่า 0 (หรือเลือกฐาน "ค่าบรรทุกรวมวัสดุ")');
        return;
      }
      const dup = freightPrices.some(
        (p) =>
          p.route.trim().toLowerCase() === cleanRoute.toLowerCase() &&
          Math.abs(p.distanceKm - distNum) < 0.01 &&
          p.effectiveDate === effectiveDate
      );
      if (dup) {
        setError('มีราคาค่าบรรทุก เส้นทาง ระยะทาง และวันที่เริ่มใช้ดังกล่าวแล้ว (ระบบเก็บรักษาประวัติแบบ Append-only)');
        return;
      }
      onAddFreightPrice({
        projectId,
        route: cleanRoute,
        distanceKm: round2(distNum),
        weightBasis: freightWeightBasis,
        ratePerTon: isIncluded ? 0 : round2(rateNum),
        effectiveDate,
      });
      setPriceValue('');
      setShowModal(false);
      return;
    }

    if (tab === 'stone') {
      const cleanSup = counterparty.trim();
      const cleanType = stoneTypeInput.trim();
      const cleanUnit = stoneUnitInput.trim() || 'ตัน';
      const cleanRoute =
        stonePricingMode === 'INCLUDED_FREIGHT' ? stoneRouteInput.trim() : '';
      const numPrice = Number(priceValue);

      if (!cleanSup || !cleanType || !effectiveDate) {
        setError('กรุณาระบุโรงโม่/ผู้ขาย ประเภทหิน-ทราย และวันที่เริ่มใช้ราคา');
        return;
      }
      if (stonePricingMode === 'INCLUDED_FREIGHT' && !cleanRoute) {
        setError('กรณีราคารวมค่าบรรทุก กรุณาระบุเส้นทาง / จุดลง');
        return;
      }
      if (!Number.isFinite(numPrice) || numPrice <= 0) {
        setError('กรุณาระบุราคาก่อน VAT ที่มากกว่า 0');
        return;
      }
      const dup = stonePrices.some(
        (p) =>
          p.supplier.trim().toLowerCase() === cleanSup.toLowerCase() &&
          p.stoneType.trim().toLowerCase() === cleanType.toLowerCase() &&
          p.unit.trim().toLowerCase() === cleanUnit.toLowerCase() &&
          p.pricingMode === stonePricingMode &&
          p.routeOrDropLocation.trim().toLowerCase() === cleanRoute.toLowerCase() &&
          p.effectiveDate === effectiveDate
      );
      if (dup) {
        setError('มีราคาหิน-ทรายตามเงื่อนไขและวันที่เริ่มใช้ดังกล่าวแล้ว (Append-only)');
        return;
      }
      onAddStonePrice({
        projectId,
        supplier: cleanSup,
        stoneType: cleanType,
        unit: cleanUnit,
        pricingMode: stonePricingMode,
        routeOrDropLocation: cleanRoute,
        effectiveDate,
        priceExclVat: round2(numPrice),
        priceInclVat: round2(numPrice * 1.07),
      });
      setPriceValue('');
      setShowModal(false);
      return;
    }

    const numPrice = Number(priceValue);
    if (!strength.trim() || !itemName.trim() || !counterparty.trim() || !effectiveDate) {
      setError('กรุณากรอกข้อมูลที่จำเป็นให้ครบถ้วน');
      return;
    }
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      setError('กรุณาระบุราคาที่มากกว่า 0');
      return;
    }

    if (tab === 'concrete') {
      const dup = concretePrices.some(
        (p) =>
          p.strength.trim().toLowerCase() === strength.trim().toLowerCase() &&
          p.supplier.trim().toLowerCase() === counterparty.trim().toLowerCase() &&
          p.effectiveDate === effectiveDate
      );
      if (dup) {
        setError('มีราคาซัพพลายเออร์ กำลังอัด และวันที่เริ่มใช้ดังกล่าวแล้ว (ระบบเก็บรักษาประวัติแบบ Append-only)');
        return;
      }
      onAddConcretePrice({
        projectId,
        strength: strength.trim(),
        productCode: productCode.trim(),
        unit: unit.trim() || 'คิว',
        itemName: itemName.trim(),
        supplier: counterparty.trim(),
        effectiveDate,
        priceExclVat: numPrice,
        priceInclVat: round2(numPrice * 1.07),
      });
    } else {
      const dup = contractorPrices.some(
        (p) =>
          p.strength.trim().toLowerCase() === strength.trim().toLowerCase() &&
          p.job.trim().toLowerCase() === counterparty.trim().toLowerCase() &&
          p.effectiveDate === effectiveDate
      );
      if (dup) {
        setError('มีราคาหักค่าคอนกรีต(ผู้รับเหมา) ในงานจ้าง กำลังอัด และวันที่เริ่มใช้ดังกล่าวแล้ว');
        return;
      }
      onAddContractorPrice({
        projectId,
        strength: strength.trim(),
        productCode: productCode.trim(),
        unit: unit.trim() || 'คิว',
        itemName: itemName.trim(),
        job: counterparty.trim(),
        effectiveDate,
        rateInclVat: numPrice,
      });
    }
    setPriceValue('');
    setShowModal(false);
  };

  const supplierSuggestions = Array.from(new Set(concretePrices.map((p) => p.supplier))).sort();
  const stoneSupplierSuggestions = Array.from(new Set(stonePrices.map((p) => p.supplier))).sort();
  const stoneTypeSuggestions = Array.from(new Set(stonePrices.map((p) => p.stoneType))).sort();
  const stoneRouteSuggestions = Array.from(
    new Set([
      ...freightPrices.map((p) => p.route),
      ...stonePrices.map((p) => p.routeOrDropLocation).filter(Boolean),
    ])
  ).sort();
  const jobSuggestions = Array.from(new Set(contractorPrices.map((p) => p.job))).sort();
  const routeSuggestions = Array.from(new Set(freightPrices.map((p) => p.route))).sort();
  const strengthSuggestions = Array.from(
    new Set([
      ...concretePrices.map((p) => p.strength),
      ...contractorPrices.map((p) => p.strength),
    ])
  ).sort();

  const importModes = useMemo<CsvImportModeOption<any>[]>(
    () => [
      {
        id: 'concrete',
        label: 'คอนกรีต (ร้านค้า)',
        title: 'นำเข้าราคากลางคอนกรีต (ร้านค้า) จาก CSV / Excel',
        columnsLabel: PRICE_CSV_SAMPLES.concrete.columnsLabel,
        sampleFilename: PRICE_CSV_SAMPLES.concrete.filename,
        sampleCsv: PRICE_CSV_SAMPLES.concrete.csv,
        parse: (raw) => parseConcretePricesCsv(raw, projectId, concretePrices),
        previewColumns: [
          { header: 'ซัพพลายเออร์', render: (r: Omit<ConcretePriceEntry, 'id' | 'createdAt'>) => r.supplier },
          { header: 'กำลังอัด', render: (r: Omit<ConcretePriceEntry, 'id' | 'createdAt'>) => <span className="font-mono font-semibold">{r.strength}</span> },
          { header: 'รายการสินค้า', render: (r: Omit<ConcretePriceEntry, 'id' | 'createdAt'>) => r.itemName },
          { header: 'วันเริ่มใช้', render: (r: Omit<ConcretePriceEntry, 'id' | 'createdAt'>) => <span className="font-mono">{formatThaiDate(r.effectiveDate)}</span> },
          { header: 'ก่อน VAT', align: 'right', render: (r: Omit<ConcretePriceEntry, 'id' | 'createdAt'>) => formatCurrency(r.priceExclVat) },
          { header: 'รวม VAT', align: 'right', render: (r: Omit<ConcretePriceEntry, 'id' | 'createdAt'>) => formatCurrency(r.priceInclVat) },
        ],
        onConfirm: (rows) => {
          if (onImportConcretePrices) onImportConcretePrices(rows);
          else rows.forEach((r) => onAddConcretePrice(r));
        },
      },
      {
        id: 'contractor',
        label: 'คอนกรีต (หักช่าง)',
        title: 'นำเข้าราคากลางคอนกรีต (หักช่าง) จาก CSV / Excel',
        columnsLabel: PRICE_CSV_SAMPLES.contractor.columnsLabel,
        sampleFilename: PRICE_CSV_SAMPLES.contractor.filename,
        sampleCsv: PRICE_CSV_SAMPLES.contractor.csv,
        parse: (raw) => parseContractorPricesCsv(raw, projectId, contractorPrices),
        previewColumns: [
          { header: 'งาน (งานจ้าง)', render: (r: Omit<ContractorPriceEntry, 'id' | 'createdAt'>) => r.job },
          { header: 'กำลังอัด', render: (r: Omit<ContractorPriceEntry, 'id' | 'createdAt'>) => <span className="font-mono font-semibold">{r.strength}</span> },
          { header: 'รายการ', render: (r: Omit<ContractorPriceEntry, 'id' | 'createdAt'>) => r.itemName },
          { header: 'วันเริ่มใช้', render: (r: Omit<ContractorPriceEntry, 'id' | 'createdAt'>) => <span className="font-mono">{formatThaiDate(r.effectiveDate)}</span> },
          { header: 'อัตราหัก (รวม VAT)', align: 'right', render: (r: Omit<ContractorPriceEntry, 'id' | 'createdAt'>) => formatCurrency(r.rateInclVat) },
        ],
        onConfirm: (rows) => {
          if (onImportContractorPrices) onImportContractorPrices(rows);
          else rows.forEach((r) => onAddContractorPrice(r));
        },
      },
      {
        id: 'stone',
        label: 'หิน-ทราย (โรงโม่)',
        title: 'นำเข้าราคากลางหิน-ทราย (โรงโม่) จาก CSV / Excel',
        columnsLabel: PRICE_CSV_SAMPLES.stone.columnsLabel,
        sampleFilename: PRICE_CSV_SAMPLES.stone.filename,
        sampleCsv: PRICE_CSV_SAMPLES.stone.csv,
        parse: (raw) => parseStonePricesCsv(raw, projectId, stonePrices),
        previewColumns: [
          { header: 'โรงโม่ / ผู้ขาย', render: (r: Omit<StonePriceEntry, 'id' | 'createdAt'>) => r.supplier },
          { header: 'ประเภทหิน-ทราย', render: (r: Omit<StonePriceEntry, 'id' | 'createdAt'>) => r.stoneType },
          { header: 'หน่วย', align: 'center', render: (r: Omit<StonePriceEntry, 'id' | 'createdAt'>) => r.unit },
          { header: 'เงื่อนไข', render: (r: Omit<StonePriceEntry, 'id' | 'createdAt'>) => (r.pricingMode === 'INCLUDED_FREIGHT' ? 'รวมค่าบรรทุก' : 'ราคาหน้าโม่') },
          { header: 'เส้นทาง/จุดลง', render: (r: Omit<StonePriceEntry, 'id' | 'createdAt'>) => r.routeOrDropLocation || '-' },
          { header: 'วันเริ่มใช้', render: (r: Omit<StonePriceEntry, 'id' | 'createdAt'>) => <span className="font-mono">{formatThaiDate(r.effectiveDate)}</span> },
          { header: 'ก่อน VAT', align: 'right', render: (r: Omit<StonePriceEntry, 'id' | 'createdAt'>) => formatCurrency(r.priceExclVat) },
        ],
        onConfirm: (rows) => {
          if (onImportStonePrices) onImportStonePrices(rows);
          else rows.forEach((r) => onAddStonePrice(r));
        },
      },
      {
        id: 'freight',
        label: 'ค่าบรรทุก',
        title: 'นำเข้าราคากลางค่าบรรทุก จาก CSV / Excel',
        columnsLabel: PRICE_CSV_SAMPLES.freight.columnsLabel,
        sampleFilename: PRICE_CSV_SAMPLES.freight.filename,
        sampleCsv: PRICE_CSV_SAMPLES.freight.csv,
        parse: (raw) => parseFreightPricesCsv(raw, projectId, freightPrices),
        previewColumns: [
          { header: 'เส้นทาง', render: (r: Omit<FreightPriceEntry, 'id' | 'createdAt'>) => r.route },
          { header: 'ระยะทาง (กม.)', align: 'right', render: (r: Omit<FreightPriceEntry, 'id' | 'createdAt'>) => formatNumber(r.distanceKm) },
          { header: 'ฐานน้ำหนัก', render: (r: Omit<FreightPriceEntry, 'id' | 'createdAt'>) => formatFreightWeightBasis(r.weightBasis) },
          { header: 'วันเริ่มใช้', render: (r: Omit<FreightPriceEntry, 'id' | 'createdAt'>) => <span className="font-mono">{formatThaiDate(r.effectiveDate)}</span> },
          { header: 'บาท/ตัน', align: 'right', render: (r: Omit<FreightPriceEntry, 'id' | 'createdAt'>) => formatCurrency(r.ratePerTon) },
        ],
        onConfirm: (rows) => {
          if (onImportFreightPrices) onImportFreightPrices(rows);
          else rows.forEach((r) => onAddFreightPrice(r));
        },
      },
    ],
    [
      projectId,
      concretePrices,
      contractorPrices,
      stonePrices,
      freightPrices,
      onImportConcretePrices,
      onImportContractorPrices,
      onImportStonePrices,
      onImportFreightPrices,
      onAddConcretePrice,
      onAddContractorPrice,
      onAddStonePrice,
      onAddFreightPrice,
    ]
  );

  return (
    <div className="space-y-4">
      <div className="border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('concrete')}
            className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
              tab === 'concrete'
                ? 'border-blue-700 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            คอนกรีต (ร้านค้า)
          </button>
          <button
            type="button"
            onClick={() => setTab('contractor')}
            className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
              tab === 'contractor'
                ? 'border-blue-700 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            คอนกรีต (หักช่าง)
          </button>
          <button
            type="button"
            onClick={() => setTab('stone')}
            className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
              tab === 'stone'
                ? 'border-blue-700 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            หิน-ทราย (โรงโม่)
          </button>
          <button
            type="button"
            onClick={() => setTab('freight')}
            className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap -mb-px ${
              tab === 'freight'
                ? 'border-blue-700 text-slate-900 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            ค่าบรรทุก
          </button>
        </div>

        {role !== 'site' && !isReadOnly && (
          <div className="flex items-center gap-2 mb-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>นำเข้า CSV / Excel</span>
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {tab === 'concrete'
                  ? 'เพิ่มราคาคอนกรีต'
                  : tab === 'contractor'
                  ? 'เพิ่มราคาหักค่าคอนกรีต'
                  : tab === 'stone'
                  ? 'เพิ่มราคาหิน-ทราย'
                  : 'เพิ่มราคาค่าบรรทุก'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Lookup Rule Banner */}
      <div className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
        {tab === 'concrete' ? (
          <span>
            <strong className="text-slate-900">เกณฑ์ดึงราคาอัตโนมัติในบิล DO:</strong>{' '}
            ซัพพลายเออร์ + กำลังอัด (str.) + วันที่เริ่มใช้ราคา (อิงจากวันที่ในบิล DO ล่าสุดที่มีผล){' '}
            <span aria-hidden="true">→</span> ใช้ราคา <strong className="text-blue-700">ราคาก่อน VAT</strong>
          </span>
        ) : tab === 'contractor' ? (
          <span>
            <strong className="text-slate-900">เกณฑ์ดึงราคาหักอัตโนมัติในบิล DO:</strong>{' '}
            งาน (งานจ้าง) + กำลังอัด (str.) + วันที่เริ่มใช้ราคา (อิงจากวันที่ในบิล DO ล่าสุดที่มีผล){' '}
            <span aria-hidden="true">→</span> ใช้ราคา <strong className="text-blue-700">อัตราหัก (รวม VAT)</strong>
          </span>
        ) : tab === 'stone' ? (
          <span>
            <strong className="text-slate-900">เกณฑ์ดึงราคาหิน-ทรายในบิล DO:</strong>{' '}
            โรงโม่/ผู้ขาย + ประเภทหิน-ทราย + วันที่เริ่มใช้ราคา (กรณีค่าบรรทุกรวมวัสดุจะจับคู่ตาม <strong className="text-blue-700">เส้นทาง/จุดลง</strong> ด้วย){' '}
            <span aria-hidden="true">→</span> ใช้ราคา <strong className="text-blue-700">ราคาก่อน VAT</strong> (รองรับหน่วย ตัน / คิว / เที่ยว)
          </span>
        ) : (
          <span>
            <strong className="text-slate-900">เกณฑ์ดึงราคาค่าบรรทุกในบิล DO หิน-ทราย:</strong>{' '}
            เส้นทาง + ระยะทาง + วันที่เริ่มใช้ราคา (อิงจากวันที่ในบิล DO ล่าสุดที่มีผล){' '}
            <span aria-hidden="true">→</span> ใช้ <strong className="text-blue-700">ฐานน้ำหนัก (ตาม DO / ตามชั่ง / รวมวัสดุ)</strong> และ <strong className="text-blue-700">อัตราบาทต่อตัน</strong>
          </span>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {tab === 'concrete' ? (
          concretePrices.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              ยังไม่มีฐานข้อมูลราคาคอนกรีตในโครงการนี้
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 whitespace-nowrap">
                    <th className="px-4 py-2.5 font-semibold">ซัพพลายเออร์</th>
                    <th className="px-4 py-2.5 font-semibold">กำลังอัด (str.)</th>
                    <th className="px-4 py-2.5 font-semibold">รหัสสินค้า</th>
                    <th className="px-4 py-2.5 font-semibold">รายการสินค้า</th>
                    <th className="px-4 py-2.5 font-semibold">วันที่เริ่มใช้ราคา</th>
                    <th className="px-4 py-2.5 font-semibold text-right">ราคาก่อน VAT</th>
                    <th className="px-4 py-2.5 font-semibold text-right">ราคารวม VAT 7%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {[...concretePrices]
                    .sort(
                      (a, b) =>
                        a.supplier.localeCompare(b.supplier, 'th') ||
                        a.strength.localeCompare(b.strength, 'th') ||
                        b.effectiveDate.localeCompare(a.effectiveDate)
                    )
                    .map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                          {p.supplier}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {p.strength}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {p.productCode || '-'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-800">{p.itemName}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {formatThaiDate(p.effectiveDate)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(p.priceExclVat)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatCurrency(p.priceInclVat)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )
        ) : tab === 'contractor' ? (
          contractorPrices.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              ยังไม่มีฐานข้อมูลราคาหักค่าคอนกรีต(ผู้รับเหมา)ในโครงการนี้
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 whitespace-nowrap">
                    <th className="px-4 py-2.5 font-semibold">งาน (งานจ้าง)</th>
                    <th className="px-4 py-2.5 font-semibold">กำลังอัด (str.)</th>
                    <th className="px-4 py-2.5 font-semibold">รหัสสินค้า</th>
                    <th className="px-4 py-2.5 font-semibold">รายการ</th>
                    <th className="px-4 py-2.5 font-semibold">วันที่เริ่มใช้ราคา</th>
                    <th className="px-4 py-2.5 font-semibold text-right">อัตราหัก (รวม VAT)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {[...contractorPrices]
                    .sort(
                      (a, b) =>
                        a.job.localeCompare(b.job, 'th') ||
                        a.strength.localeCompare(b.strength, 'th') ||
                        b.effectiveDate.localeCompare(a.effectiveDate)
                    )
                    .map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                          {p.job}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {p.strength}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {p.productCode || '-'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-800">{p.itemName}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {formatThaiDate(p.effectiveDate)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(p.rateInclVat)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )
        ) : tab === 'stone' ? (
          stonePrices.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              ยังไม่มีฐานข้อมูลราคาหิน-ทรายในโครงการนี้
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 whitespace-nowrap">
                    <th className="px-4 py-2.5 font-semibold">โรงโม่ / ผู้ขาย</th>
                    <th className="px-4 py-2.5 font-semibold">ประเภทหิน-ทราย</th>
                    <th className="px-4 py-2.5 font-semibold text-center">หน่วย</th>
                    <th className="px-4 py-2.5 font-semibold">เงื่อนไขราคา</th>
                    <th className="px-4 py-2.5 font-semibold">เส้นทาง / จุดลง</th>
                    <th className="px-4 py-2.5 font-semibold">วันที่เริ่มใช้ราคา</th>
                    <th className="px-4 py-2.5 font-semibold text-right">ราคาก่อน VAT</th>
                    <th className="px-4 py-2.5 font-semibold text-right">ราคารวม VAT 7%</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {[...stonePrices]
                    .sort(
                      (a, b) =>
                        a.supplier.localeCompare(b.supplier, 'th') ||
                        a.stoneType.localeCompare(b.stoneType, 'th') ||
                        a.pricingMode.localeCompare(b.pricingMode) ||
                        b.effectiveDate.localeCompare(a.effectiveDate)
                    )
                    .map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                          {p.supplier}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">
                          {p.stoneType}
                        </td>
                        <td className="px-4 py-2.5 text-center text-slate-700 whitespace-nowrap">
                          {p.unit}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <span
                            className={
                              p.pricingMode === 'INCLUDED_FREIGHT'
                                ? 'text-emerald-700 font-medium'
                                : 'text-slate-700 font-medium'
                            }
                          >
                            {p.pricingMode === 'INCLUDED_FREIGHT'
                              ? 'รวมค่าบรรทุก'
                              : 'ราคาหน้าโม่'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-700">
                          {p.pricingMode === 'INCLUDED_FREIGHT'
                            ? p.routeOrDropLocation || '-'
                            : 'ทุกเส้นทาง (แยกค่าบรรทุก)'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {formatThaiDate(p.effectiveDate)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(p.priceExclVat)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatCurrency(p.priceInclVat)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )
        ) : freightPrices.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            ยังไม่มีฐานข้อมูลราคาค่าบรรทุกในโครงการนี้
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 whitespace-nowrap">
                  <th className="px-4 py-2.5 font-semibold">เส้นทาง</th>
                  <th className="px-4 py-2.5 font-semibold text-right">ระยะทาง (กม.)</th>
                  <th className="px-4 py-2.5 font-semibold">ฐานน้ำหนัก</th>
                  <th className="px-4 py-2.5 font-semibold">วันที่เริ่มใช้ราคา</th>
                  <th className="px-4 py-2.5 font-semibold text-right">อัตราบาทต่อตัน</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {[...freightPrices]
                  .sort(
                    (a, b) =>
                      a.route.localeCompare(b.route, 'th') ||
                      a.distanceKm - b.distanceKm ||
                      b.effectiveDate.localeCompare(a.effectiveDate)
                  )
                  .map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-slate-900">{p.route}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatNumber(p.distanceKm)} กม.
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span
                          className={
                            p.weightBasis === 'INCLUDED_IN_MATERIAL'
                              ? 'text-emerald-700 font-medium'
                              : p.weightBasis === 'SCALE'
                              ? 'text-amber-800 font-medium'
                              : 'text-slate-700 font-medium'
                          }
                        >
                          {formatFreightWeightBasis(p.weightBasis)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {formatThaiDate(p.effectiveDate)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {p.weightBasis === 'INCLUDED_IN_MATERIAL'
                          ? '0.00 (รวมวัสดุ)'
                          : formatCurrency(p.ratePerTon)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg shadow-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {tab === 'concrete'
                  ? 'เพิ่มราคาคอนกรีต (ร้านค้า) ตามวันที่มีผล'
                  : tab === 'contractor'
                  ? 'เพิ่มราคาหักค่าคอนกรีต(ผู้รับเหมา) ตามวันที่มีผล'
                  : tab === 'stone'
                  ? 'เพิ่มราคาหิน-ทราย (โรงโม่ / ผู้ขาย) ตามวันที่มีผล'
                  : 'เพิ่มราคาค่าบรรทุก ตามเส้นทางและวันที่มีผล'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
                  {error}
                </div>
              )}

              {tab === 'freight' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">เส้นทาง *</label>
                    <input
                      type="text"
                      required
                      list="freightRouteSuggest"
                      value={freightRoute}
                      onChange={(e) => setFreightRoute(e.target.value)}
                      placeholder="เช่น โรงโม่ศิลาชัย → แพลนต์คอนกรีต A (กม.15)"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                    <datalist id="freightRouteSuggest">
                      {routeSuggestions.map((r) => (
                        <option key={r} value={r} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      ระยะทาง (กม.) *
                    </label>
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      required
                      value={freightDistanceKm}
                      onChange={(e) => setFreightDistanceKm(e.target.value)}
                      placeholder="เช่น 18"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-right"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      วันที่เริ่มใช้ราคา *
                    </label>
                    <input
                      type="date"
                      required
                      value={effectiveDate}
                      onChange={(e) => setEffectiveDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">ฐานน้ำหนัก *</label>
                    <select
                      value={freightWeightBasis}
                      onChange={(e) => {
                        const next = e.target.value as FreightWeightBasis;
                        setFreightWeightBasis(next);
                        if (next === 'INCLUDED_IN_MATERIAL') {
                          setPriceValue('0');
                        } else if (priceValue === '0') {
                          setPriceValue('');
                        }
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="DO_BILL">ตาม DO (น้ำหนักบิลโรงโม่)</option>
                      <option value="SCALE">ตามชั่ง (น้ำหนักตั๋วชั่งหน้างาน)</option>
                      <option value="INCLUDED_IN_MATERIAL">ค่าบรรทุกรวมวัสดุ (0 บาท)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      อัตราบาทต่อตัน *
                    </label>
                    <input
                      type="number"
                      min={freightWeightBasis === 'INCLUDED_IN_MATERIAL' ? '0' : '0.01'}
                      step="0.01"
                      required
                      disabled={freightWeightBasis === 'INCLUDED_IN_MATERIAL'}
                      value={freightWeightBasis === 'INCLUDED_IN_MATERIAL' ? '0' : priceValue}
                      onChange={(e) => setPriceValue(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-right disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>

                  {freightWeightBasis === 'INCLUDED_IN_MATERIAL' && (
                    <div className="col-span-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600">
                      บิลที่เลือกเส้นทางนี้จะตั้งค่าบรรทุกเป็น <strong className="text-slate-900">0.00 บาท</strong> และไม่ส่งรายการไปวางบิลค่าบรรทุก (FRT-) ซ้ำซ้อน
                    </div>
                  )}
                </div>
              ) : tab === 'stone' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">
                      โรงโม่ / ผู้ขาย *
                    </label>
                    <PartnerSelectControl
                      required
                      value={counterparty}
                      onChange={setCounterparty}
                      partners={partners}
                      partnerRole="SUPPLIER"
                      extraSuggestions={stoneSupplierSuggestions}
                      role={role}
                      onQuickAddPartner={onQuickAddPartner}
                      placeholder="เลือกจากทะเบียน เช่น โรงโม่ศิลาชัย บุรีรัมย์"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      ประเภทหิน-ทราย *
                    </label>
                    <input
                      type="text"
                      required
                      list="stonePriceTypeSuggest"
                      value={stoneTypeInput}
                      onChange={(e) => setStoneTypeInput(e.target.value)}
                      placeholder="เช่น หิน 3/4 นิ้ว / ทรายหยาบ"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                    <datalist id="stonePriceTypeSuggest">
                      {stoneTypeSuggestions.map((t) => (
                        <option key={t} value={t} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">หน่วย *</label>
                    <input
                      type="text"
                      required
                      list="stonePriceUnitSuggest"
                      value={stoneUnitInput}
                      onChange={(e) => setStoneUnitInput(e.target.value)}
                      placeholder="ตัน / คิว / เที่ยว"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                    <datalist id="stonePriceUnitSuggest">
                      <option value="ตัน" />
                      <option value="คิว" />
                      <option value="เที่ยว" />
                    </datalist>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">เงื่อนไขราคา *</label>
                    <select
                      value={stonePricingMode}
                      onChange={(e) => {
                        const next = e.target.value as StonePricingMode;
                        setStonePricingMode(next);
                        if (next === 'EX_QUARRY') setStoneRouteInput('');
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="EX_QUARRY">ราคาหน้าโม่ (แยกค่าบรรทุก)</option>
                      <option value="INCLUDED_FREIGHT">รวมค่าบรรทุก (แยกตามเส้นทาง/จุดลง)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      วันที่เริ่มใช้ราคา *
                    </label>
                    <input
                      type="date"
                      required
                      value={effectiveDate}
                      onChange={(e) => setEffectiveDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>

                  {stonePricingMode === 'INCLUDED_FREIGHT' && (
                    <div className="col-span-2">
                      <label className="block font-medium text-slate-700 mb-1">
                        เส้นทาง / จุดลง (สำหรับราคารวมค่าบรรทุก) *
                      </label>
                      <input
                        type="text"
                        required
                        list="stonePriceRouteSuggest"
                        value={stoneRouteInput}
                        onChange={(e) => setStoneRouteInput(e.target.value)}
                        placeholder="เช่น แพลนต์คอนกรีต A (กม.15) หรือ โรงโม่ศิลาชัย → หน้างาน"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                      <datalist id="stonePriceRouteSuggest">
                        {stoneRouteSuggestions.map((r) => (
                          <option key={r} value={r} />
                        ))}
                      </datalist>
                    </div>
                  )}

                  <div className="col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">
                      ราคาก่อน VAT (บาท / {stoneUnitInput.trim() || 'หน่วย'}) *
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={priceValue}
                      onChange={(e) => setPriceValue(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-right"
                    />
                  </div>

                  {Number(priceValue) > 0 && (
                    <div className="col-span-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-[11px]">
                      <span className="text-slate-600">ราคารวม VAT 7% (คำนวณอัตโนมัติ):</span>
                      <strong className="font-mono tabular-nums text-slate-900">
                        {formatCurrency(round2(Number(priceValue) * 1.07))} บาท/
                        {stoneUnitInput.trim() || 'หน่วย'}
                      </strong>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">
                      {tab === 'concrete' ? 'ซัพพลายเออร์ *' : 'งาน (งานจ้าง) *'}
                    </label>
                    {tab === 'concrete' ? (
                      <PartnerSelectControl
                        required
                        value={counterparty}
                        onChange={setCounterparty}
                        partners={partners}
                        partnerRole="SUPPLIER"
                        extraSuggestions={supplierSuggestions}
                        role={role}
                        onQuickAddPartner={onQuickAddPartner}
                        placeholder="เลือกโรงปูน / แพลนต์คอนกรีตจากทะเบียน"
                      />
                    ) : (
                      <>
                        <input
                          type="text"
                          required
                          list="priceCounterpartySuggest"
                          value={counterparty}
                          onChange={(e) => setCounterparty(e.target.value)}
                          placeholder="ชื่องานจ้าง"
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        />
                        <datalist id="priceCounterpartySuggest">
                          {jobSuggestions.map((v) => (
                            <option key={v} value={v} />
                          ))}
                        </datalist>
                      </>
                    )}
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">กำลังอัด (str.) *</label>
                    <input
                      type="text"
                      required
                      list="priceStrengthSuggest"
                      value={strength}
                      onChange={(e) => setStrength(e.target.value)}
                      placeholder="เช่น 240 KSC"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                    <datalist id="priceStrengthSuggest">
                      {strengthSuggestions.map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">วันที่เริ่มใช้ราคา *</label>
                    <input
                      type="date"
                      required
                      value={effectiveDate}
                      onChange={(e) => setEffectiveDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">รหัสสินค้า</label>
                    <input
                      type="text"
                      value={productCode}
                      onChange={(e) => setProductCode(e.target.value)}
                      placeholder={tab === 'concrete' ? 'CPAC-240' : 'DED-240-FDN'}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      {tab === 'concrete' ? 'ราคาก่อน VAT (บาท) *' : 'อัตราหัก (รวม VAT) (บาท) *'}
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={priceValue}
                      onChange={(e) => setPriceValue(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-right"
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="block font-medium text-slate-700 mb-1">
                      {tab === 'concrete' ? 'รายการสินค้า *' : 'รายการ *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={itemName}
                      onChange={(e) => setItemName(e.target.value)}
                      placeholder={
                        tab === 'concrete'
                          ? 'เช่น คอนกรีตผสมเสร็จ 240 KSC'
                          : 'เช่น หักค่าคอนกรีตงานฐานรากและตอม่อ'
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>

                  {tab === 'concrete' && Number(priceValue) > 0 && (
                    <div className="col-span-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-[11px]">
                      <span className="text-slate-600">ราคารวม VAT 7% (คำนวณอัตโนมัติ):</span>
                      <strong className="font-mono tabular-nums text-slate-900">
                        {formatCurrency(round2(Number(priceValue) * 1.07))} บาท/คิว
                      </strong>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3.5 py-2 border border-slate-300 rounded-lg text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  บันทึกราคาใหม่
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <CsvImportModal
        open={showImportModal && (role === 'admin' || role === 'office')}
        onClose={() => setShowImportModal(false)}
        modes={importModes}
        initialModeId={tab}
      />
    </div>
  );
};
