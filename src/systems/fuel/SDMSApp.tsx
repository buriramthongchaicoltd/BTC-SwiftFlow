import ExistingSdmsApp from './App';
import type { User } from './types';
import type {
  CentralMasterDataStore,
} from '../../integrations/sharedMasterData';
import './fuel.css';

interface SDMSAppProps {
  unifiedUser: User;
  centralMasterData?: CentralMasterDataStore;
  onOpenFinance?: (target?: { handoffId?: string; dbmId?: string }) => void;
  onOpenProcurementBilling?: (target?: {
    projectName?: string;
    billingDocId?: string;
    docId?: string;
    section?: 'pr' | 'po' | 'billing_vr';
    billingTrack?: 'concrete' | 'general' | 'stone_material' | 'fuel';
  }) => void;
  onOpenMasterData?: (masterTab?: 'companies' | 'tanks') => void;
}

export default function SDMSApp({
  unifiedUser,
  centralMasterData,
  onOpenFinance,
  onOpenProcurementBilling,
  onOpenMasterData,
}: SDMSAppProps) {
  return (
    <div className="fuel-system">
      <ExistingSdmsApp
        unifiedUser={unifiedUser}
        centralMasterData={centralMasterData}
        onOpenFinance={onOpenFinance}
        onOpenProcurementBilling={onOpenProcurementBilling}
        onOpenMasterData={onOpenMasterData}
      />
    </div>
  );
}
