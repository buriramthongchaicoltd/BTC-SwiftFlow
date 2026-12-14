import { Transaction, Disbursement, TodoTask } from '../types';
import { ExpenseTransactionModal } from './transactions/ExpenseTransactionModal';
import { IncomeTransactionModal } from './transactions/IncomeTransactionModal';
import { InterAccountTransferModal } from './transactions/InterAccountTransferModal';

interface NewTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    tx: Omit<Transaction, 'id' | 'createdAt'>,
    existingId?: string,
    pairedTx?: Omit<Transaction, 'id' | 'createdAt'>
  ) => void;
  editingTransaction?: Transaction | null;
  disbursements?: Disbursement[];
  existingTransactions?: Transaction[];
  projectsList: string[];
  accountsList: string[];
  companiesList: string[];
  initialType?: 'expense' | 'income' | 'transfer';
  initialCompany?: string;
  initialAccount?: string;
  initialDescription?: string;
  initialAmount?: number;
  initialDate?: string;
  initialPlanTaskId?: string;
  todoTasks?: TodoTask[];
  layoutMode?: 'modal' | 'inline';
  onDirtyChange?: (isDirty: boolean) => void;
}

export function NewTransactionModal({
  isOpen,
  onClose,
  onSave,
  editingTransaction,
  disbursements = [],
  existingTransactions = [],
  projectsList,
  initialType = 'expense',
  initialCompany,
  initialAccount,
  initialDescription,
  initialAmount,
  initialDate,
  initialPlanTaskId,
  todoTasks = [],
  layoutMode = 'modal',
  onDirtyChange
}: NewTransactionModalProps) {
  if (!isOpen) return null;

  if (editingTransaction) {
    const isEditingIncome = (editingTransaction.debit || 0) > 0 && (editingTransaction.credit || 0) === 0;
    if (isEditingIncome) {
      return (
        <IncomeTransactionModal
          isOpen={isOpen}
          onClose={onClose}
          onSave={onSave}
          editingTransaction={editingTransaction}
          existingTransactions={existingTransactions}
          todoTasks={todoTasks}
          projectsList={projectsList}
          layoutMode={layoutMode}
          onDirtyChange={onDirtyChange}
        />
      );
    }

    return (
      <ExpenseTransactionModal
        isOpen={isOpen}
        onClose={onClose}
        onSave={onSave}
        editingTransaction={editingTransaction}
        disbursements={disbursements}
        existingTransactions={existingTransactions}
        todoTasks={todoTasks}
        projectsList={projectsList}
        layoutMode={layoutMode}
        onDirtyChange={onDirtyChange}
      />
    );
  }

  if (initialType === 'transfer') {
    return (
      <InterAccountTransferModal
        isOpen={isOpen}
        onClose={onClose}
        onSave={onSave}
        existingTransactions={existingTransactions}
        projectsList={projectsList}
        initialCompany={initialCompany}
        initialSourceAccount={initialAccount}
        initialDescription={initialDescription}
        initialAmount={initialAmount}
        initialDate={initialDate}
        layoutMode={layoutMode}
        onDirtyChange={onDirtyChange}
      />
    );
  }

  if (initialType === 'income') {
    return (
      <IncomeTransactionModal
        isOpen={isOpen}
        onClose={onClose}
        onSave={onSave}
        existingTransactions={existingTransactions}
        todoTasks={todoTasks}
        projectsList={projectsList}
        initialCompany={initialCompany}
        initialAccount={initialAccount}
        initialDescription={initialDescription}
        initialAmount={initialAmount}
        initialDate={initialDate}
        initialPlanTaskId={initialPlanTaskId}
        layoutMode={layoutMode}
        onDirtyChange={onDirtyChange}
      />
    );
  }

  return (
    <ExpenseTransactionModal
      isOpen={isOpen}
      onClose={onClose}
      onSave={onSave}
      disbursements={disbursements}
      existingTransactions={existingTransactions}
      todoTasks={todoTasks}
      projectsList={projectsList}
      initialCompany={initialCompany}
      initialAccount={initialAccount}
      initialDescription={initialDescription}
      initialAmount={initialAmount}
      initialDate={initialDate}
      initialPlanTaskId={initialPlanTaskId}
      layoutMode={layoutMode}
      onDirtyChange={onDirtyChange}
    />
  );
}
