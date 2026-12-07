import React from 'react';
import { styled } from 'storybook/theming';
import { DeboAlert } from '../ui/DeboAlert.jsx';
import { DeboBadge } from '../ui/DeboBadge.jsx';
import { DeboCollapsible } from '../ui/DeboCollapsible.jsx';
import { DeboEmptyState } from '../ui/DeboEmptyState.jsx';
import { DeboLink } from '../ui/DeboLink.jsx';
import { DeboLoading } from '../ui/DeboLoading.jsx';
import { DeboPageLayout } from '../ui/DeboPageLayout.jsx';
import { DeboTable } from '../ui/DeboTable.jsx';
import { useReferences } from '../../hooks/useReferences.js';
import { groupByReference } from '../../../tools/reference-history';

const Heading = styled.h3(({ theme }) => ({
  fontSize: theme.typography.size.l1,
  fontWeight: theme.typography.weight.bold,
  color: theme.color.defaultText,
  paddingBottom: 8,
  marginBottom: 16,
  borderBottom: `1px solid ${theme.appBorderColor}`,
}));

/** Publication time in the viewer's locale, e.g. `28.09.2026, 15:30`. */
export const formatPublished = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';

export const APPROVAL_COLORS = { approved: 'green', pending: 'yellow', rejected: 'red', stale: 'red', none: 'gray' };

const unique = (values) => [...new Set(values)].join(', ');

/** `Revision n` as a link to the revision's first capture, plain text when it has none. */
function RevisionLink({ entry }) {
  if (entry.status === 'ok' && entry.captures[0])
    return <DeboLink storyId={entry.captures[0].storyId}>Revision {entry.number}</DeboLink>;
  return entry.number ? `Revision ${entry.number}` : null;
}

function UsedBy({ stories }) {
  if (!stories.length) return '—';
  return stories.map((storyId) => (
    <div key={storyId}>
      <DeboLink storyId={storyId}>{storyId}</DeboLink>
    </div>
  ));
}

function Status({ entry }) {
  return (
    <span role="alert">
      <DeboBadge color="red">{entry.status}</DeboBadge> {entry.error ?? 'Capture workflow not finished'}
    </span>
  );
}

function HistoryLine({ entry }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
      <RevisionLink entry={entry} />
      {entry.number === undefined && <DeboTable.Mono>{entry.label}</DeboTable.Mono>}
      <span>{formatPublished(entry.publishedAt)}</span>
      {entry.status === 'ok' ? (
        <DeboBadge color={APPROVAL_COLORS[entry.approval]}>{entry.approval}</DeboBadge>
      ) : (
        <Status entry={entry} />
      )}
      {entry.boundStories.length > 0 && <DeboBadge color="yellow">still used</DeboBadge>}
      {entry.boundStories.length > 0 && (
        <span>
          Used by: <UsedBy stories={entry.boundStories} />
        </span>
      )}
    </div>
  );
}

export function DeboReferencesOverview() {
  const { data, error, loading } = useReferences();
  const references = data?.references ?? [];
  const groups = groupByReference(references);

  return (
    <DeboPageLayout gap="8">
      <Heading>References</Heading>
      {loading && <DeboLoading />}
      {error && <DeboAlert type="error">Reference inventory could not be loaded: {error}</DeboAlert>}
      {!loading && !error && references.length === 0 && (
        <DeboEmptyState
          message="No published references yet"
          command="/debo extract-reference"
          filePath="designbook/references/"
        />
      )}
      {groups.length > 0 && (
        <DeboTable
          columns={['Reference', 'Captured', 'Published', 'Approval', 'Used by']}
          rows={groups}
          renderRow={({ id, current: ref, history }) => (
            <React.Fragment key={id}>
              <tr>
                <DeboTable.Td>
                  <div>{ref.status === 'ok' ? `${ref.source.kind}: ${ref.source.identity}` : <Status entry={ref} />}</div>
                  <div style={{ fontSize: 11 }}>
                    <DeboTable.Mono>{ref.binding}</DeboTable.Mono>
                  </div>
                </DeboTable.Td>
                <DeboTable.Td>
                  {ref.captures.length > 0 && (
                    <>
                      <div>Subjects: {unique(ref.captures.map((c) => c.subject))}</div>
                      <div>Views: {unique(ref.captures.map((c) => c.view))}</div>
                      <div>States: {unique(ref.captures.map((c) => c.state))}</div>
                    </>
                  )}
                  <div>
                    <RevisionLink entry={ref} />
                  </div>
                </DeboTable.Td>
                <DeboTable.Td>{formatPublished(ref.publishedAt)}</DeboTable.Td>
                <DeboTable.Td>
                  <DeboBadge color={APPROVAL_COLORS[ref.approval]}>{ref.approval}</DeboBadge>
                </DeboTable.Td>
                <DeboTable.Td>
                  <UsedBy stories={ref.boundStories} />
                </DeboTable.Td>
              </tr>
              {history.length > 0 && (
                <tr>
                  <DeboTable.Td colSpan={5}>
                    <DeboCollapsible variant="action-summary" title={`History (${history.length})`} id={`ref-history-${id}`}>
                      {history.map((entry) => (
                        <HistoryLine key={entry.binding} entry={entry} />
                      ))}
                    </DeboCollapsible>
                  </DeboTable.Td>
                </tr>
              )}
            </React.Fragment>
          )}
        />
      )}
    </DeboPageLayout>
  );
}
