import { QcBranchMonthScores } from '@/components/qc/QcBranchMonthScores';

export const dynamic = 'force-dynamic';

export default function BranchScorePage() {
  return (
    <div className="app-page">
      <QcBranchMonthScores />
    </div>
  );
}
