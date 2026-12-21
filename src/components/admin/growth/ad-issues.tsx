import type { createTranslator } from '@/admin/i18n';
import { parseIssue } from '@/domain/growth/ads';

type T = ReturnType<typeof createTranslator>;

/** One issue code as a sentence: where it is, what is wrong, and the numbers. */
export function issueText(t: T, issue: string): string {
  const { scope, code, detail } = parseIssue(issue);
  const [have, want] = detail.split('/');
  const what =
    code === 'text_removed'
      ? t('ads.issue.text_removed', { reason: t(`ads.reason.${detail}`) })
      : t(`ads.issue.${code}`, { detail, have: have ?? '', want: want ?? '', n: detail });
  if (!scope) return what;
  return `${t(scope.kind === 'group' ? 'ads.group' : 'ads.ad', { n: scope.n })}: ${what}`;
}

export function AdIssues({ t, issues }: { t: T; issues: string[] }) {
  if (!issues.length) return null;
  return (
    <ul className="list-disc pl-5 text-caption text-accent-clay-text" data-testid="ads-issues">
      {issues.map((i) => (
        <li key={i}>{issueText(t, i)}</li>
      ))}
    </ul>
  );
}
