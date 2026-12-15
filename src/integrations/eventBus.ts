/**
 * IntegrationEventBus - รวม event listener ทั้งระบบไว้ที่เดียว
 * ป้องกันหน่วยความจำรั่วและสถานะไม่สอดคล้องจากการลงทะเบียน event ซ้ำในหลายคอมโพเนนต์
 */
type EventListener = (event: Event) => void;

const listenerRegistry = new Map<string, Set<EventListener>>();

function makeWrapper(eventName: string): EventListener {
  return (e: Event) => {
    const set = listenerRegistry.get(eventName);
    if (!set) return;
    for (const fn of set) fn(e);
  };
}

export function onIntegrationEvent(eventName: string, listener: EventListener): () => void {
  if (typeof window === 'undefined') return () => {};

  if (!listenerRegistry.has(eventName)) {
    listenerRegistry.set(eventName, new Set());
    window.addEventListener(eventName, makeWrapper(eventName));
  }
  listenerRegistry.get(eventName)!.add(listener);

  return () => {
    const set = listenerRegistry.get(eventName);
    set?.delete(listener);
    if (set?.size === 0) {
      listenerRegistry.delete(eventName);
      window.removeEventListener(eventName, makeWrapper(eventName));
    }
  };
}

export function emitIntegrationEvent(eventName: string, detail?: unknown): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(eventName, { detail, bubbles: false }));
}

export const INTEGRATION_EVENTS = {
  BILLING_HANDOFFS: 'btc-swiftflow:billing-handoffs-updated',
  FUEL_HANDOFFS: 'btc-swiftflow:fuel-handoffs-updated',
  UNIFIED_MASTER_DATA: 'btc-swiftflow:unified-master-data-updated',
  PROCUREMENT_WORKSPACE_SYNC: 'btc-swiftflow:procurement-workspace-updated',
  FUEL_WORKSPACE_SYNC: 'btc-swiftflow:fuel-workspace-updated',
  CROSS_LINKS: 'btc-swiftflow:cross-links-updated',
  CROSS_SYSTEM_NAVIGATE: 'btc-swiftflow:cross-navigate',
  FINANCE_RECORDS_SYNC: 'btc-swiftflow:finance-records-sync',
  BILLING_STATUS_UPDATED: 'btc-swiftflow:billing-status-updated',
} as const;
