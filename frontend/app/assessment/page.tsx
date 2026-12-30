import type { Metadata } from 'next';
import AssessmentPreview from './preview';

export const metadata: Metadata = {
  title: 'Care Coordination Assessment | ScriptishRx Preview',
  description: 'Preview the ScriptishRx Care Coordination Assessment.',
};

export default function AssessmentPage() {
  return <AssessmentPreview />;
}
