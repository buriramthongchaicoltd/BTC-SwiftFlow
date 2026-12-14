import { Activity, ArrowDownRight, ArrowLeftRight, ArrowUpRight, Calculator, ChevronDown, ChevronRight, Clock3, Database, Download, FileDown, FileSpreadsheet, FileText, Filter, MoreHorizontal, Plus, Printer, Settings2, ShieldCheck, Upload, Wallet, X } from 'lucide-react';
import { moduleById } from '../data/modules';
import { downloadCsv } from '../utils/csv';
import { formatBaht, formatDate, nextAction, statusClass } from '../utils/presentation';
import type { ModuleId, ModuleRecord, ProjectRecord, WorkspaceData } from '../types';

export function PageHeading({
  module,
  action,
  onCreate,
  onImport,
  onExport,
  isImporting = false,
}: {
  module: ModuleId;
  action?: string;
  onCreate?: () => void;
  onImport?: () => void;
  onExport?: () => void;
  isImporting?: boolean;
}) {
  const definition = moduleById[module];
  const Icon = definition.icon;
  return (
    <div className="page-heading">
      <div className="heading-copy">
        <div className="eyebrow"><Icon size={15} />{definition.group}</div>
        <h1>{definition.label}</h1>
        <p>{definition.description}</p>
      </div>
      <div className="heading-actions">
        {onImport && <button className="button button--secondary" onClick={onImport}><Upload size={16} />{isImporting ? 'กำลังนำเข้า' : 'นำเข้า CSV'}</button>}
        {onExport && <button className="button button--secondary button--icon-label" onClick={onExport}><Download size={16} /><span>ส่งออก</span></button>}
        {onCreate && action && <button className="button button--primary" onClick={onCreate}><Plus size={17} />{action}</button>}
      </div>
    </div>
  );
}

export function DashboardPage({
  workspace,
  onNavigate,
  onCreate,
}: {
  workspace: WorkspaceData;
  onNavigate: (module: ModuleId) => void;
  onCreate: (module?: ModuleId) => void;
}) {
  const cash = (workspace.collections.accounts ?? []).reduce((sum, item) => sum + item.amount, 0);
  const pending = (workspace.collections.approvals ?? []).filter((item) => item.status.includes('รอ'));
  const openRequests = (workspace.collections.requisitions ?? []).filter((item) => item.status.includes('รอ'));
  const expense = (workspace.collections.ledger ?? []).filter((item) => item.category === 'รายจ่าย').reduce((sum, item) => sum + item.amount, 0);
  const recent = [...(workspace.collections.disbursements ?? []), ...(workspace.collections.payments ?? [])].slice(0, 5);
  const bars = [42, 59, 47, 76, 63, 88, 72, 96, 68, 84, 74, 100];

  return (
    <>
      <PageHeading module="dashboard" />
      <div className="dashboard-welcome">
        <div>
          <span className="welcome-date">{new Intl.DateTimeFormat('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}</span>
          <h2>ภาพรวมการดำเนินงาน</h2>
          <p>ติดตามโครงการ งานจัดซื้อ และรายการทางการเงินจากพื้นที่ทำงานเดียว</p>
        </div>
        <button className="button button--primary" onClick={() => onCreate('disbursements')}><Plus size={17} />สร้างใบขอตั้งเบิก</button>
      </div>
      <section className="kpi-grid" aria-label="ตัวชี้วัดภาพรวม">
        <MetricCard title="เงินคงเหลือในบัญชี" value={formatBaht(cash)} detail="ยอดจำลองจากบัญชีที่บันทึกไว้" icon={Wallet} tone="blue" trend="ข้อมูลทดลอง" />
        <MetricCard title="รออนุมัติ" value={String(pending.length)} detail={`${formatBaht(pending.reduce((sum, item) => sum + item.amount, 0))} รอดำเนินการ`} icon={ShieldCheck} tone="orange" trend="เปิดคิวอนุมัติ" onClick={() => onNavigate('approvals')} />
        <MetricCard title="คำขอซื้อค้าง" value={String(openRequests.length)} detail={`${formatBaht(openRequests.reduce((sum, item) => sum + item.amount, 0))} ตามคำขอ`} icon={FileText} tone="gold" trend="เปิดใบขอซื้อ" onClick={() => onNavigate('requisitions')} />
        <MetricCard title="รายจ่ายในบัญชี" value={formatBaht(expense)} detail="รายการที่บันทึกในสมุดรายวัน" icon={ArrowDownRight} tone="green" trend="เปิดสมุดรายวัน" onClick={() => onNavigate('ledger')} />
      </section>

      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <div className="panel-heading">
            <div><h3>กระแสเงินสด</h3><p>ภาพรวมการเคลื่อนไหวในข้อมูลทดลอง</p></div>
            <button className="select-button" onClick={() => onNavigate('reports')}>6 เดือน <ChevronDown size={14} /></button>
          </div>
          <div className="chart-summary"><strong>{formatBaht(cash)}</strong><span className="change-pill"><ArrowUpRight size={14} />ข้อมูลจำลอง</span></div>
          <div className="bar-chart" role="img" aria-label="กราฟรายรับรายจ่ายรายเดือนจากข้อมูลทดลอง">
            {bars.map((height, index) => (
              <div className="bar-column" key={index}>
                <div className="bar-track">
                  <span className="bar-income" style={{ height: `${height}%` }} />
                  <span className="bar-expense" style={{ height: `${Math.max(14, height * 0.62)}%` }} />
                </div>
                <small>{['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][index]}</small>
              </div>
            ))}
          </div>
          <div className="chart-legend"><span><i className="legend-dot legend-dot--blue" />รายรับ</span><span><i className="legend-dot legend-dot--orange" />รายจ่าย</span><small>กราฟตัวอย่าง ไม่ใช่ข้อมูลบัญชีจริง</small></div>
        </section>

        <section className="panel project-panel">
          <div className="panel-heading">
            <div><h3>โครงการที่ดำเนินงาน</h3><p>งบประมาณและความคืบหน้าล่าสุด</p></div>
            <button className="text-button" onClick={() => onNavigate('projects')}>ดูโครงการ <ChevronRight size={14} /></button>
          </div>
          <div className="project-list">
            {workspace.projects.slice(0, 3).map((project) => (
              <button className="project-row" key={project.id} onClick={() => onNavigate('projects')}>
                <span className="project-code">{project.code.slice(-2)}</span>
                <span className="project-info"><strong>{project.name}</strong><small>{project.code} · ใช้ไป {formatBaht(project.spent)}</small><span className="progress-track"><i style={{ width: `${project.progress}%` }} /></span></span>
                <b>{project.progress}%</b>
              </button>
            ))}
          </div>
          <button className="panel-footer-action" onClick={() => onCreate('projects')}><Plus size={15} />เพิ่มโครงการ</button>
        </section>

        <section className="panel approvals-panel">
          <div className="panel-heading">
            <div><h3>รายการรอดำเนินการ</h3><p>รายการที่ต้องตรวจสอบหรืออนุมัติ</p></div>
            <span className="count-badge">{pending.length} รายการ</span>
          </div>
          <div className="compact-list">
            {pending.slice(0, 3).map((item) => (
              <button className="compact-row" key={item.id} onClick={() => onNavigate('approvals')}>
                <span className="compact-icon"><Clock3 size={16} /></span>
                <span className="compact-copy"><strong>{item.name}</strong><small>{item.reference} · {item.project}</small></span>
                <span className="compact-amount">{formatBaht(item.amount)}</span>
              </button>
            ))}
            {pending.length === 0 && <div className="empty-state">ไม่มีรายการที่รออนุมัติ</div>}
          </div>
          <button className="panel-footer-action" onClick={() => onNavigate('approvals')}>เปิดศูนย์อนุมัติ <ChevronRight size={15} /></button>
        </section>

        <section className="panel activity-panel">
          <div className="panel-heading"><div><h3>รายการล่าสุด</h3><p>การเบิกและการจ่ายล่าสุด</p></div><button className="icon-button" aria-label="เปิดรายการจ่ายเงิน" onClick={() => onNavigate('payments')}><MoreHorizontal size={18} /></button></div>
          <div className="activity-list">
            {recent.map((item) => (
              <button className="activity-row" key={item.id} onClick={() => onNavigate(item.category === 'โอนเงิน' ? 'payments' : 'disbursements')}>
                <span className={`activity-icon ${item.category === 'โอนเงิน' ? 'activity-icon--orange' : ''}`}>{item.category === 'โอนเงิน' ? <ArrowLeftRight size={16} /> : <FileText size={16} />}</span>
                <span><strong>{item.name}</strong><small>{item.reference} · {formatDate(item.date)}</small></span>
                <span className="activity-value">{formatBaht(item.amount)}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

function MetricCard({
  title,
  value,
  detail,
  icon: Icon,
  tone,
  trend,
  onClick,
}: {
  title: string;
  value: string;
  detail: string;
  icon: typeof Wallet;
  tone: string;
  trend: string;
  onClick?: () => void;
}) {
  return (
    <button className={`metric-card ${onClick ? 'metric-card--clickable' : ''}`} onClick={onClick} disabled={!onClick}>
      <div className="metric-top"><span>{title}</span><span className={`metric-icon metric-icon--${tone}`}><Icon size={18} /></span></div>
      <strong className="metric-value">{value}</strong>
      <div className="metric-bottom"><span>{detail}</span><small>{trend}</small></div>
    </button>
  );
}

export function ProjectsPage({
  projects,
  records,
  query,
  statusFilter,
  onStatusFilter,
  onCreate,
  onOpen,
  onExport,
  onImport,
  onEdit,
}: {
  projects: ProjectRecord[];
  records: ModuleRecord[];
  query: string;
  statusFilter: string;
  onStatusFilter: (status: string) => void;
  onCreate: () => void;
  onOpen: (record: ModuleRecord) => void;
  onExport: () => void;
  onImport: () => void;
  onEdit: (record: ModuleRecord) => void;
}) {
  return (
    <>
      <PageHeading module="projects" action="สร้างโครงการ" onCreate={onCreate} onImport={onImport} onExport={onExport} />
      <div className="project-cards">
        {projects.filter((project) => !query || `${project.name} ${project.code}`.toLocaleLowerCase('th-TH').includes(query.toLocaleLowerCase('th-TH'))).map((project) => (
          <article className="project-card" key={project.id}>
            <div className="project-card-head"><span className="project-code-chip">{project.code}</span><span className={statusClass(project.status)}>{project.status}</span></div>
            <button className="project-card-title" onClick={() => {
              const record = records.find((item) => item.id === project.id);
              if (record) onOpen(record);
            }}>{project.name}</button>
            <div className="project-budget"><span>งบประมาณ</span><strong>{formatBaht(project.budget)}</strong></div>
            <div className="project-progress-label"><span>ความคืบหน้า</span><b>{project.progress}%</b></div>
            <div className="progress-track progress-track--large"><i style={{ width: `${project.progress}%` }} /></div>
            <div className="project-card-foot"><span>ใช้ไป {formatBaht(project.spent)}</span><button className="text-button" onClick={() => {
              const record = records.find((item) => item.id === project.id);
              if (record) onEdit(record);
            }}>แก้ไขข้อมูล</button></div>
          </article>
        ))}
      </div>
      <RecordTable
        module="projects"
        records={records}
        statusFilter={statusFilter}
        onStatusFilter={onStatusFilter}
        onOpen={onOpen}
        onAdvance={() => undefined}
        onEdit={onEdit}
        hideActions
        query={query}
      />
    </>
  );
}

export function ModulePage({
  module,
  records,
  allRecords,
  projectFilter,
  statusFilter,
  onStatusFilter,
  onCreate,
  onOpen,
  onAdvance,
  onExport,
  onImport,
  onEdit,
  isImporting,
}: {
  module: ModuleId;
  records: ModuleRecord[];
  allRecords: ModuleRecord[];
  projectFilter: string;
  statusFilter: string;
  onStatusFilter: (status: string) => void;
  onCreate: () => void;
  onOpen: (record: ModuleRecord) => void;
  onAdvance: (module: ModuleId, record: ModuleRecord) => void;
  onExport: () => void;
  onImport: () => void;
  onEdit: (record: ModuleRecord) => void;
  isImporting: boolean;
}) {
  const statuses = [...new Set(allRecords.map((record) => record.status))];
  const total = records.reduce((sum, record) => sum + record.amount, 0);
  const pendingCount = allRecords.filter((record) => /รอ|กำหนด/.test(record.status)).length;
  const definition = moduleById[module];
  const showImport = ['requisitions', 'purchase_orders', 'delivery_general', 'delivery_stone', 'billing_materials', 'billing_freight', 'disbursements', 'payments', 'accounts', 'ledger', 'companies', 'partners', 'prices'].includes(module);
  const showCreate = Boolean(definition.createLabel);

  return (
    <>
      <PageHeading
        module={module}
        action={showCreate ? definition.createLabel : undefined}
        onCreate={showCreate ? onCreate : undefined}
        onImport={showImport ? onImport : undefined}
        onExport={() => onExport()}
        isImporting={isImporting}
      />
      <section className="summary-strip">
        <div><span>รายการในมุมมอง</span><strong>{records.length} <small>รายการ</small></strong></div>
        <div><span>ยอดรวมที่แสดง</span><strong>{formatBaht(total)}</strong></div>
        <div><span>รอดำเนินการ</span><strong>{pendingCount} <small>รายการ</small></strong></div>
        <div><span>ตัวกรองโครงการ</span><strong className="summary-project">{projectFilter}</strong></div>
      </section>
      {module === 'billing_audit' && <MatchNotice records={allRecords} />}
      {module === 'po_matrix' && <MatrixNotice records={allRecords} />}
      {module === 'boq' && <BoqNotice records={allRecords} />}
      <RecordTable
        module={module}
        records={records}
        statusFilter={statusFilter}
        onStatusFilter={onStatusFilter}
        onOpen={onOpen}
        onAdvance={onAdvance}
        onEdit={onEdit}
        statuses={statuses}
        query=""
      />
    </>
  );
}

function RecordTable({
  module,
  records,
  statusFilter,
  onStatusFilter,
  onOpen,
  onAdvance,
  onEdit,
  statuses,
  hideActions = false,
  query,
}: {
  module: ModuleId;
  records: ModuleRecord[];
  statusFilter: string;
  onStatusFilter: (status: string) => void;
  onOpen: (record: ModuleRecord) => void;
  onAdvance: (module: ModuleId, record: ModuleRecord) => void;
  onEdit: (record: ModuleRecord) => void;
  statuses?: string[];
  hideActions?: boolean;
  query: string;
}) {
  const statusOptions = statuses ?? [...new Set(records.map((record) => record.status))];
  return (
    <section className="panel table-panel">
      <div className="table-toolbar">
        <div><h3>รายการทั้งหมด</h3><span>{records.length} รายการ{query ? ` · ค้นหา “${query}”` : ''}</span></div>
        <div className="table-tools">
          <label className="filter-select"><Filter size={15} /><span className="sr-only">กรองสถานะ</span><select value={statusFilter} onChange={(event) => onStatusFilter(event.target.value)}><option>ทั้งหมด</option>{statusOptions.filter((status) => status !== 'ทั้งหมด').map((status) => <option key={status}>{status}</option>)}</select></label>
          <button className="icon-button desktop-only" aria-label="ตั้งค่าตาราง" title="ตั้งค่าตาราง"><Settings2 size={17} /></button>
        </div>
      </div>
      {records.length ? (
        <div className="table-scroll">
          <table>
            <thead><tr><th>เลขที่ / รายการ</th><th>โครงการ</th><th>คู่ค้า / ผู้รับผิดชอบ</th><th>วันที่</th><th className="amount-cell">จำนวนเงิน</th><th>สถานะ</th><th className="actions-cell">การทำงาน</th></tr></thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.id}>
                  <td><button className="record-title" onClick={() => onOpen(record)}><strong>{record.reference}</strong><span>{record.name}</span></button></td>
                  <td><span className="cell-primary">{record.project}</span><small className="cell-secondary">{record.category}</small></td>
                  <td><span className="cell-primary">{record.partner}</span><small className="cell-secondary">{record.linkedReference ? `อ้างอิง ${record.linkedReference}` : record.description}</small></td>
                  <td className="date-cell">{formatDate(record.date)}</td>
                  <td className="amount-cell">{record.amount ? formatBaht(record.amount) : '—'}</td>
                  <td><span className={statusClass(record.status)}><i />{record.status}</span></td>
                  <td className="actions-cell">
                    {!hideActions && <div className="row-actions">
                      <button className="row-action-primary" onClick={() => onAdvance(module, record)}>{nextAction(module, record.status)}</button>
                      <button className="icon-button row-more" aria-label={`รายละเอียด ${record.reference}`} onClick={() => onOpen(record)}><MoreHorizontal size={17} /></button>
                      <button className="sr-only" onClick={() => onEdit(record)}>แก้ไข {record.reference}</button>
                    </div>}
                    {hideActions && <button className="icon-button" aria-label={`เปิด ${record.reference}`} onClick={() => onOpen(record)}><ChevronRight size={16} /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state"><div className="empty-icon"><FileText size={21} /></div><strong>ไม่พบรายการ</strong><span>ลองเปลี่ยนตัวกรองหรือเพิ่มรายการใหม่</span></div>
      )}
      <div className="table-footer"><span>แสดง {records.length} รายการ</span><span>ข้อมูลบันทึกในเบราว์เซอร์นี้</span></div>
    </section>
  );
}

function MatchNotice({ records }: { records: ModuleRecord[] }) {
  const matched = records.filter((record) => /ตรวจแล้ว|ผ่าน|อนุมัติ/.test(record.status)).length;
  return <section className="workflow-notice"><span className="workflow-notice-icon"><ShieldCheck size={19} /></span><span><strong>ตรวจสอบ 3 เอกสารก่อนส่งการเงิน</strong><small>เทียบยอดใบสั่งซื้อ (PO) ใบรับของ (DO) และใบแจ้งหนี้ · ตรวจแล้ว {matched} จาก {records.length} รายการ</small></span><span className="workflow-steps"><i>PO</i><b>+</b><i>DO</i><b>+</b><i>Invoice</i></span></section>;
}

function MatrixNotice({ records }: { records: ModuleRecord[] }) {
  const total = records.reduce((sum, record) => sum + record.amount, 0);
  return <section className="workflow-notice"><span className="workflow-notice-icon workflow-notice-icon--blue"><ArrowLeftRight size={18} /></span><span><strong>ตารางเปรียบเทียบยอดตามใบสั่งซื้อ</strong><small>ยอด PO ทั้งหมด {formatBaht(total)} · ตรวจรับและวางบิลจากเลขอ้างอิงเดียวกัน</small></span><span className="matrix-legend"><i /><span>สั่งซื้อ</span><i /><span>รับของ</span><i /><span>วางบิล</span></span></section>;
}

function BoqNotice({ records }: { records: ModuleRecord[] }) {
  const total = records.reduce((sum, record) => sum + record.amount, 0);
  return <section className="workflow-notice"><span className="workflow-notice-icon workflow-notice-icon--gold"><FileSpreadsheet size={18} /></span><span><strong>โครงสร้างงบประมาณโครงการ</strong><small>{records.length} หมวดงานที่บันทึก · มูลค่ารายการ {formatBaht(total)}</small></span><button className="button button--secondary button--small" onClick={() => window.print()}><Printer size={15} />พิมพ์สรุป</button></section>;
}

export function ReportsPage({ workspace }: { workspace: WorkspaceData }) {
  const ledger = workspace.collections.ledger ?? [];
  const income = ledger.filter((item) => item.category === 'รายรับ').reduce((sum, item) => sum + item.amount, 0);
  const expense = ledger.filter((item) => item.category === 'รายจ่าย').reduce((sum, item) => sum + item.amount, 0);
  const cards = [
    { title: 'รายรับใน GL', amount: income, icon: ArrowUpRight, tone: 'green' },
    { title: 'รายจ่ายใน GL', amount: expense, icon: ArrowDownRight, tone: 'orange' },
    { title: 'กระแสเงินสดสุทธิ', amount: income - expense, icon: ArrowLeftRight, tone: 'blue' },
  ];
  return (
    <>
      <PageHeading module="reports" onExport={() => downloadCsv(ledger, 'btc-swiftflow-ledger.csv')} />
      <div className="report-card-grid">{cards.map(({ title, amount, icon: Icon, tone }) => <article className="report-card" key={title}><span className={`metric-icon metric-icon--${tone}`}><Icon size={18} /></span><span>{title}</span><strong>{formatBaht(amount)}</strong><small>คำนวณจากสมุดรายวันข้อมูลทดลอง</small></article>)}</div>
      <section className="panel table-panel"><div className="table-toolbar"><div><h3>งบประมาณและต้นทุนโครงการ</h3><span>ข้อมูลสรุปแยกตามโครงการ</span></div><button className="button button--secondary button--small" onClick={() => window.print()}><Printer size={15} />พิมพ์รายงาน</button></div><div className="table-scroll"><table><thead><tr><th>โครงการ</th><th>งบประมาณ</th><th>ต้นทุนที่บันทึก</th><th>งบคงเหลือ</th><th>ความคืบหน้า</th></tr></thead><tbody>{workspace.projects.map((project) => <tr key={project.id}><td><strong className="cell-primary">{project.name}</strong><small className="cell-secondary">{project.code}</small></td><td>{formatBaht(project.budget)}</td><td>{formatBaht(project.spent)}</td><td>{formatBaht(project.budget - project.spent)}</td><td><span className="report-progress"><i><b style={{ width: `${project.progress}%` }} /></i>{project.progress}%</span></td></tr>)}</tbody></table></div></section>
    </>
  );
}

export function TaxPage({ workspace }: { workspace: WorkspaceData }) {
  const disbursements = workspace.collections.disbursements ?? [];
  const total = disbursements.reduce((sum, item) => sum + item.amount, 0);
  const vat = Math.round(total * 7 / 107);
  const wht = Math.round(total * 0.03);
  return (
    <>
      <PageHeading module="tax" onExport={() => downloadCsv(disbursements, 'btc-swiftflow-tax.csv')} />
      <div className="tax-banner"><div className="tax-banner-icon"><Calculator size={19} /></div><div><strong>สรุปภาษีจากใบตั้งเบิกในพื้นที่ทำงาน</strong><span>ยอดด้านล่างเป็นค่าประมาณจากชุดข้อมูลทดลอง อัตราจริงให้ตรวจตามประเภทเอกสาร</span></div><button className="button button--secondary button--small" onClick={() => window.print()}><Printer size={15} />พิมพ์สรุป</button></div>
      <div className="tax-grid"><article><span>ฐานรายการตั้งเบิก</span><strong>{formatBaht(total)}</strong><small>{disbursements.length} รายการ</small></article><article><span>VAT 7% โดยประมาณ</span><strong>{formatBaht(vat)}</strong><small>คำนวณรวมจากยอดทดลอง</small></article><article><span>WHT 3% โดยประมาณ</span><strong>{formatBaht(wht)}</strong><small>อัตราเพื่อแสดงตัวอย่าง</small></article></div>
      <section className="panel table-panel"><div className="table-toolbar"><div><h3>รายการสำหรับตรวจภาษี</h3><span>จำแนกตามประเภทเอกสารและคู่ค้า</span></div></div><div className="table-scroll"><table><thead><tr><th>เลขที่ / รายการ</th><th>คู่ค้า</th><th>ประเภทเอกสาร</th><th>ยอดก่อนภาษี</th><th>VAT โดยประมาณ</th><th>WHT โดยประมาณ</th></tr></thead><tbody>{disbursements.map((item) => <tr key={item.id}><td><strong className="cell-primary">{item.reference}</strong><small className="cell-secondary">{item.name}</small></td><td>{item.partner}</td><td>{item.category}</td><td>{formatBaht(item.amount - Math.round(item.amount * 7 / 107))}</td><td>{formatBaht(Math.round(item.amount * 7 / 107))}</td><td>{formatBaht(Math.round(item.amount * 0.03))}</td></tr>)}</tbody></table></div></section>
    </>
  );
}

export function AnalysisPage({ workspace }: { workspace: WorkspaceData }) {
  const cash = (workspace.collections.accounts ?? []).reduce((sum, account) => sum + account.amount, 0);
  const pending = (workspace.collections.disbursements ?? []).filter((item) => /รอ/.test(item.status));
  const due = pending.reduce((sum, item) => sum + item.amount, 0);
  return (
    <>
      <PageHeading module="ai_analysis" />
      <div className="analysis-banner"><span className="analysis-icon"><Activity size={20} /></span><div><strong>สรุปจากข้อมูลที่อยู่ในเบราว์เซอร์</strong><p>หน้านี้ยังไม่เรียก AI หรือส่งข้อมูลไปบริการภายนอก ใช้ตัวเลขทดลองเพื่อเตรียมโครงหน้าวิเคราะห์</p></div><span className="status status--neutral">ไม่มี AI/API</span></div>
      <div className="analysis-grid"><article className="analysis-card"><span>เงินสดตัวอย่าง</span><strong>{formatBaht(cash)}</strong><small>รวมยอดบัญชีที่บันทึกไว้ในเครื่อง</small></article><article className="analysis-card"><span>ยอดตั้งเบิกรอจ่าย</span><strong>{formatBaht(due)}</strong><small>{pending.length} รายการที่ยังไม่เสร็จสิ้น</small></article><article className="analysis-card"><span>แนวโน้มจากข้อมูลปัจจุบัน</span><strong>{cash >= due ? 'รองรับยอดค้างตัวอย่าง' : 'ควรตรวจยอดคงเหลือ'}</strong><small>เปรียบเทียบยอดเงินตัวอย่างกับใบตั้งเบิกที่รอดำเนินการ</small></article></div>
      <section className="panel insight-panel"><h3>ข้อควรตรวจสอบ</h3><ul><li>ตรวจยอดบัญชีและรายการกระทบยอดก่อนใช้ตัวเลขในรายงาน</li><li>เชื่อมยอดตั้งเบิกกับกำหนดจ่ายเพื่อดูภาระเงินสดตามช่วงเวลา</li><li>ตรวจรายการ PO, DO และใบแจ้งหนี้ที่ยังจับคู่ไม่ครบ</li></ul></section>
    </>
  );
}

export function DocumentsPage({ onPrint }: { onPrint: () => void }) {
  const templates = [
    ['PR', 'ใบขอสั่งซื้อ', 'คำขอวัสดุจากหน้างาน'],
    ['PO', 'ใบสั่งซื้อ', 'เอกสารสั่งซื้อสินค้าและบริการ'],
    ['DO', 'ใบรับ-เบิกวัสดุ', 'รับของและเบิกใช้หน้างาน'],
    ['VR', 'ใบรับวางบิลวัสดุ', 'ตรวจใบแจ้งหนี้ค่าวัสดุ'],
    ['FRT', 'ใบรับวางบิลขนส่ง', 'ตรวจค่าบรรทุกและตั๋วชั่ง'],
    ['DBM', 'ใบขอตั้งเบิก', 'เอกสารขออนุมัติจ่ายเงิน'],
    ['PV', 'ใบสำคัญจ่าย', 'บันทึกการจ่ายและแนบหลักฐาน'],
    ['IPC', 'ใบเบิกงวดงาน', 'เบิกค่างวดผู้รับเหมาช่วง'],
    ['DED', 'ใบหักผู้รับเหมา', 'สรุปรายการหักจากงวดงาน'],
    ['BOQ', 'แบบสรุป BOQ', 'รายการปริมาณและงบประมาณ'],
    ['QC', 'ใบตรวจรับงาน', 'บันทึกผลตรวจคุณภาพหน้างาน'],
    ['TAX', 'รายงานภาษี', 'รายการ VAT และหัก ณ ที่จ่าย'],
  ];
  return (
    <>
      <PageHeading module="documents" />
      <div className="document-intro"><span className="document-intro-icon"><FileText size={20} /></span><div><strong>แบบฟอร์มงานก่อสร้างและบัญชี</strong><p>เลือกแบบฟอร์มเพื่อเปิดมุมมองพิมพ์ A4 ข้อมูลจริงจะเชื่อมกับรายการเมื่อระบบฐานข้อมูลพร้อม</p></div></div>
      <div className="document-grid">{templates.map(([code, title, description]) => <button className="document-card" key={code} onClick={onPrint}><span className="document-code">{code}</span><span className="document-copy"><strong>{title}</strong><small>{description}</small></span><span className="document-open"><Printer size={15} /></span></button>)}</div>
    </>
  );
}

export function DataSettingsPage({
  onExport,
  onImport,
  onReset,
  updatedAt,
  onExportCsv,
}: {
  onExport: () => void;
  onImport: () => void;
  onReset: () => void;
  updatedAt: string;
  onExportCsv: () => void;
}) {
  return (
    <>
      <PageHeading module="data_settings" />
      <section className="data-status-card"><div className="data-status-icon"><Database size={20} /></div><div><strong>พื้นที่ทำงานนี้ยังไม่เชื่อมฐานข้อมูล</strong><p>รายการถูกเก็บไว้ใน Local Storage ของเบราว์เซอร์นี้ ข้อมูลจะไม่ส่งไปเซิร์ฟเวอร์หรือบริการภายนอก</p></div><span className="status status--amber"><i />โหมดในเครื่อง</span></section>
      <div className="settings-grid">
        <article className="panel settings-card"><span className="settings-icon"><FileDown size={18} /></span><h3>สำรองข้อมูล</h3><p>ดาวน์โหลดรายการทั้งหมดในรูปแบบ JSON เพื่อเก็บเป็นไฟล์สำรอง</p><button className="button button--primary" onClick={onExport}><Download size={16} />ดาวน์โหลดข้อมูล</button></article>
        <article className="panel settings-card"><span className="settings-icon settings-icon--blue"><Upload size={18} /></span><h3>นำเข้าข้อมูลสำรอง</h3><p>นำไฟล์สำรอง BTC SwiftFlow กลับมาแทนข้อมูลในพื้นที่นี้</p><button className="button button--secondary" onClick={onImport}><Upload size={16} />เลือกไฟล์ JSON</button></article>
        <article className="panel settings-card"><span className="settings-icon settings-icon--red"><X size={18} /></span><h3>เริ่มข้อมูลทดลองใหม่</h3><p>คืนค่าข้อมูลตัวอย่างและลบรายการที่จัดเก็บในเบราว์เซอร์นี้</p><button className="button button--danger" onClick={onReset}>คืนค่าข้อมูลทดลอง</button></article>
        <article className="panel settings-card"><span className="settings-icon settings-icon--gold"><Download size={18} /></span><h3>ส่งออกรายการ CSV</h3><p>ส่งออกรายการในหน้าข้อมูลนี้ตามรูปแบบตาราง CSV</p><button className="button button--secondary" onClick={onExportCsv}><Download size={16} />ดาวน์โหลด CSV</button></article>
      </div>
      <div className="storage-footnote">บันทึกครั้งล่าสุด: {new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(updatedAt))}</div>
    </>
  );
}

