import { CheckDocumentation, checkMetadata } from '../shared';
import { CHECK_DOCUMENTATION } from '@/lib/check-documentation';
const doc = CHECK_DOCUMENTATION.find(d => d.slug === 'ai-visibility')!;
export const metadata = checkMetadata(doc.slug, doc.title, doc.summary);
export default function Page() { return <CheckDocumentation slug="ai-visibility" />; }
