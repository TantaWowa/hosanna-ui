import React from 'react';
import ResizableTwoColumnTable from './ResizableTwoColumnTable';
import RenderObjValue from '../ElementDetails/RenderObjValue';
import ErrorBoundary from '../../layouts/ErrorBoundary';
import Tooltip from './Tooltip';

export type FieldValue = { field: string; value: unknown };

type FieldValueTableProps = {
  items: FieldValue[];
  onChange: (field: string, value: unknown) => void;
  /** Field key → error message(s) for tooltips and row highlight */
  fieldErrors?: Record<string, string>;
};

const ID_FIELDS = ['id', '_hid'];

const PropertyValueFallback = () => (
  <span className="text-gray-500 italic text-sm">[unable to display]</span>
);

const propertyErrorTooltipContent = (text: string) => (
  <span className="block whitespace-pre-wrap text-left text-red-100">{text}</span>
);

const FieldValueTable: React.FC<FieldValueTableProps> = ({ items, onChange, fieldErrors = {} }) => {
  const rows = items.map(({ field, value }) => {
    const err = fieldErrors[field];
    const nameSpan = (
      <span
        className={
          ID_FIELDS.includes(field)
            ? 'break-all leading-none font-medium text-cyan-300'
            : 'break-all leading-none'
        }
      >
        {field}
      </span>
    );
    const valueInner = (
      <div className="w-full min-w-0 max-w-full overflow-visible">
        <ErrorBoundary fallback={<PropertyValueFallback />}>
          <RenderObjValue
            value={value}
            field={field}
            onChange={onChange}
            propertyErrorMessage={err}
          />
        </ErrorBoundary>
      </div>
    );
    return {
      id: field,
      left: err ? (
        <Tooltip content={propertyErrorTooltipContent(err)} className="block w-full" delay={150} maxCh={64}>
          {nameSpan}
        </Tooltip>
      ) : (
        nameSpan
      ),
      right: err ? (
        <Tooltip content={propertyErrorTooltipContent(err)} className="block w-full min-w-0" delay={150} maxCh={64}>
          {valueInner}
        </Tooltip>
      ) : (
        valueInner
      ),
    };
  });

  return (
    <ResizableTwoColumnTable
      rows={rows}
      initialLeftWidthPx="auto"
      rowClassName={(row) =>
        fieldErrors[row.id]
          ? 'bg-red-950/45 border-l-2 border-l-red-500/70 hover:bg-red-900/45 hover:[&>span]:text-red-100'
          : undefined
      }
    />
  );
};

export default FieldValueTable;
