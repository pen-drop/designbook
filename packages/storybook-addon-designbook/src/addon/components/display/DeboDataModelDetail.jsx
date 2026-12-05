import React, { useState, useEffect } from 'react';
import { styled } from 'storybook/theming';
import { SyntaxHighlighter } from 'storybook/internal/components';
import { DeboBadge } from '../ui/DeboBadge.jsx';
import { DeboCollapsible } from '../ui/DeboCollapsible.jsx';
import { DeboGrid } from '../ui/DeboGrid.jsx';
import { DeboTable } from '../ui/DeboTable.jsx';
import { ENTITY_BADGE_COLORS } from './entityColors.js';
import { loadDesignbookFile } from '../designbookApi.js';

const BackButton = styled.button(({ theme }) => ({
  background: 'none',
  border: 'none',
  color: theme.color.secondary,
  cursor: 'pointer',
  fontSize: theme.typography.size.s2,
  padding: '4px 0',
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  '&:hover': { textDecoration: 'underline' },
}));

const Header = styled.div({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  marginTop: 8,
});

const Title = styled.h2(({ theme }) => ({
  fontSize: 22,
  fontWeight: theme.typography.weight.bold,
  color: theme.color.defaultText,
  margin: 0,
}));

const Description = styled.p(({ theme }) => ({
  fontSize: theme.typography.size.s2,
  color: theme.textMutedColor,
  marginTop: 4,
  marginBottom: 16,
}));

const EntityPath = styled.code(({ theme }) => ({
  fontSize: theme.typography.size.s1,
  color: theme.textMutedColor,
  fontFamily: theme.typography.fonts.mono,
}));

const SubRow = styled.div(({ theme }) => ({
  fontSize: theme.typography.size.s1,
  color: theme.textMutedColor,
  marginTop: 4,
}));

const ViewModeCard = styled.div(({ theme }) => ({
  background: theme.background.content,
  border: `1px solid ${theme.appBorderColor}`,
  borderRadius: 8,
  padding: 16,
  marginBottom: 12,
}));

const ViewModeTitle = styled.h4(({ theme }) => ({
  fontSize: theme.typography.size.s2,
  fontWeight: 600,
  color: theme.color.defaultText,
  margin: '0 0 8px 0',
}));

const MetaLine = styled.div(({ theme }) => ({
  fontSize: theme.typography.size.s1,
  color: theme.textMutedColor,
  marginBottom: 4,
}));

function FieldsTable({ fields }) {
  const entries = Object.entries(fields || {});
  if (entries.length === 0) return null;

  return (
    <DeboTable
      columns={['Name', 'Type', 'Title', 'Req', 'Multi', 'Details']}
      rows={entries}
      renderRow={([name, def]) => (
        <tr key={name}>
          <DeboTable.Td><DeboTable.Mono>{name}</DeboTable.Mono></DeboTable.Td>
          <DeboTable.Td><DeboTable.Mono>{def.type}</DeboTable.Mono></DeboTable.Td>
          <DeboTable.Td>{def.title || ''}</DeboTable.Td>
          <DeboTable.Td>{def.required ? '✓' : ''}</DeboTable.Td>
          <DeboTable.Td>{def.multiple ? '✓' : ''}</DeboTable.Td>
          <DeboTable.Td>
            {def.settings && (
              <SubRow>
                <strong>settings:</strong>{' '}
                <DeboTable.Mono>{JSON.stringify(def.settings)}</DeboTable.Mono>
              </SubRow>
            )}
            {def.hint && (
              <SubRow>
                <strong>hint:</strong> {def.hint}
              </SubRow>
            )}
            {def.description && (
              <SubRow>{def.description}</SubRow>
            )}
          </DeboTable.Td>
        </tr>
      )}
    />
  );
}

function MappingExpression({ dir, entityType, bundle, mode }) {
  const [expression, setExpression] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    loadDesignbookFile(`${dir}/${entityType}.${bundle}.${mode}.jsonata`)
      .then((content) => {
        setExpression(content);
        setLoading(false);
      });
  }, [dir, entityType, bundle, mode]);

  if (loading) return <MetaLine>Loading mapping...</MetaLine>;
  if (!expression) return <MetaLine style={{ fontStyle: 'italic' }}>No {dir} file found</MetaLine>;

  return (
    <div style={{ maxHeight: 300, overflow: 'auto' }}>
      <SyntaxHighlighter language="json" copyable={false}>
        {expression}
      </SyntaxHighlighter>
    </div>
  );
}

function ViewModesSection({ entityType, bundle, viewModes }) {
  const entries = Object.entries(viewModes || {});
  if (entries.length === 0) return null;

  return (
    <>
      {entries.map(([name, def]) => (
        <ViewModeCard key={name}>
          <ViewModeTitle>{name}</ViewModeTitle>
          <MetaLine>
            <strong>builder:</strong> <DeboTable.Mono>{def.builder}</DeboTable.Mono>
          </MetaLine>
          {def.settings && (
            <MetaLine>
              <strong>settings:</strong> <DeboTable.Mono>{JSON.stringify(def.settings)}</DeboTable.Mono>
            </MetaLine>
          )}
          <DeboCollapsible title="Entity Mapping" defaultOpen={false}>
            <MappingExpression dir="entity-mapping" entityType={entityType} bundle={bundle} mode={name} />
          </DeboCollapsible>
        </ViewModeCard>
      ))}
    </>
  );
}

function FormModesSection({ entityType, bundle, formModes }) {
  const entries = Object.entries(formModes || {});
  if (entries.length === 0) return null;

  return (
    <>
      {entries.map(([name, def]) => (
        <ViewModeCard key={name}>
          <ViewModeTitle>{name}</ViewModeTitle>
          <MetaLine>
            <strong>builder:</strong> <DeboTable.Mono>{def.builder}</DeboTable.Mono>
          </MetaLine>
          {def.settings && (
            <MetaLine>
              <strong>settings:</strong> <DeboTable.Mono>{JSON.stringify(def.settings)}</DeboTable.Mono>
            </MetaLine>
          )}
          <DeboCollapsible title="Form Mapping" defaultOpen={false}>
            <MappingExpression dir="form-mapping" entityType={entityType} bundle={bundle} mode={name} />
          </DeboCollapsible>
        </ViewModeCard>
      ))}
    </>
  );
}

const TITLE_KEYS = ['label', 'title'];
const DESCRIPTION_KEYS = ['purpose', 'description'];

/** Config entry: title, description and the remaining properties of `def` as a read-only table. */
function ConfigDetail({ entityType, bundle, def, onBack }) {
  const titleKey = TITLE_KEYS.find((k) => def[k]);
  const descriptionKey = DESCRIPTION_KEYS.find((k) => def[k]);
  const rows = Object.entries(def).filter(([k]) => k !== titleKey && k !== descriptionKey);
  return (
    <DeboGrid gap="lg">
      <div>
        <BackButton onClick={onBack}>← Back to Data Model</BackButton>
        <Header>
          <Title>{def[titleKey] || bundle}</Title>
          <DeboBadge color={ENTITY_BADGE_COLORS[entityType] || 'red'}>{entityType}</DeboBadge>
        </Header>
        <EntityPath>{entityType}.{bundle}</EntityPath>
        {descriptionKey && <Description>{def[descriptionKey]}</Description>}
      </div>
      {rows.length > 0 && (
        <DeboTable
          columns={['Property', 'Value']}
          rows={rows}
          renderRow={([name, value]) => (
            <tr key={name}>
              <DeboTable.Td><DeboTable.Mono>{name}</DeboTable.Mono></DeboTable.Td>
              <DeboTable.Td>
                {value !== null && typeof value === 'object' ? (
                  <pre style={{ margin: 0 }}>{JSON.stringify(value, null, 2)}</pre>
                ) : (
                  String(value)
                )}
              </DeboTable.Td>
            </tr>
          )}
        />
      )}
    </DeboGrid>
  );
}

export function DeboDataModelDetail({ entityType, bundle, def, onBack, kind = 'content' }) {
  if (kind === 'config') return <ConfigDetail entityType={entityType} bundle={bundle} def={def} onBack={onBack} />;
  return (
    <DeboGrid gap="lg">
      <div>
        <BackButton onClick={onBack}>← Back to Data Model</BackButton>
        <Header>
          <Title>{def.title || bundle}</Title>
          <DeboBadge color={ENTITY_BADGE_COLORS[entityType] || 'red'}>{entityType}</DeboBadge>
        </Header>
        <EntityPath>{entityType}.{bundle}</EntityPath>
        {def.description && <Description>{def.description}</Description>}
      </div>

      <DeboCollapsible title="Fields" count={def.fields ? Object.keys(def.fields).length : 0} defaultOpen={true}>
        <FieldsTable fields={def.fields} />
      </DeboCollapsible>

      {def.view_modes && Object.keys(def.view_modes).length > 0 && (
        <DeboCollapsible title="View Modes" count={Object.keys(def.view_modes).length} defaultOpen={true}>
          <ViewModesSection entityType={entityType} bundle={bundle} viewModes={def.view_modes} />
        </DeboCollapsible>
      )}

      {def.form_modes && Object.keys(def.form_modes).length > 0 && (
        <DeboCollapsible title="Form Modes" count={Object.keys(def.form_modes).length} defaultOpen={true}>
          <FormModesSection entityType={entityType} bundle={bundle} formModes={def.form_modes} />
        </DeboCollapsible>
      )}
    </DeboGrid>
  );
}
