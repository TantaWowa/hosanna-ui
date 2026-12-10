import { useState, type FC } from 'react';

import FieldValueTable from '../shared/FieldValueTable';
import Breadcrumbs from './Breadcrumbs';

type ObjectPropertiesComponentProps = {
  objDetails: Record<string, unknown> | null;
  onChange: (field: string, value: unknown) => void;
  fieldErrors: Record<string, string>;
  headerHeight: number;
  scrollToTop: () => void;
};

/**
 * Detects objects that are string-like (numeric indices 0,1,2,... with single-char values).
 * These can come from Roku serialization - avoid showing one row per character.
 */
function isStringLikeObject(obj: Record<string, unknown>): boolean {
  const keys = Object.keys(obj);
  if (keys.length === 0) return false;
  const sortedNumeric = keys.map((k) => Number(k)).filter((k) => !Number.isNaN(k)).sort((a, b) => a - b);
  if (sortedNumeric.length !== keys.length) return false; // has non-numeric keys
  for (let i = 0; i < sortedNumeric.length; i++) {
    if (sortedNumeric[i] !== i) return false;
  }
  return Object.values(obj).every((v) => typeof v === 'string' && v.length <= 1);
}
function stringLikeObjectToValue(obj: Record<string, unknown>): string {
  return Object.keys(obj).sort((a, b) => Number(a) - Number(b)).map((k) => obj[k]).join('');
}
/**
 * Objects from Roku can have both numeric indices (string serialized as 0,1,2,...) AND other
 * keys (e.g. isFragmentChild). Extract the string-like numeric subset into "(value)" and keep
 * the rest as normal properties.
 */
function extractStringLikeSubset(obj: Record<string, unknown>): Record<string, unknown> {
  // SG nodes (Font, Label, etc.) from the backend do not have a (value) key - do not add synthetic (value)
  if (obj && typeof obj === 'object' && '_sgNodeType' in obj) return obj;
  const keys = Object.keys(obj);
  const numericKeys = keys.filter((k) => !Number.isNaN(Number(k))).map((k) => Number(k)).sort((a, b) => a - b);
  const nonNumericKeys = keys.filter((k) => Number.isNaN(Number(k)));
  if (numericKeys.length === 0) return obj;
  const isContiguous = numericKeys.every((k, i) => k === i);
  const allSingleChar = numericKeys.every((k) => {
    const v = obj[String(k)];
    return typeof v === 'string' && v.length <= 1;
  });
  if (!isContiguous || !allSingleChar) return obj;
  const str = numericKeys.map((k) => obj[String(k)]).join('');
  const rest: Record<string, unknown> = {};
  for (const k of nonNumericKeys) rest[k] = obj[k];
  rest['(value)'] = str;
  return rest;
}
const ObjectPropertiesComponent: FC<ObjectPropertiesComponentProps> = ({ objDetails, onChange, fieldErrors = {}, headerHeight, scrollToTop }) => {
  const [filter, setFilter] = useState('');
  const isPlainObject = typeof objDetails === 'object' && objDetails !== null && !Array.isArray(objDetails);
  let detailsToShow: Record<string, unknown>;
  if (typeof objDetails === 'string') { detailsToShow = { '(value)': objDetails }; }
  else if (isPlainObject && isStringLikeObject(objDetails as Record<string, unknown>)) {
    detailsToShow = { '(value)': stringLikeObjectToValue(objDetails as Record<string, unknown>) };
  } else if (isPlainObject) {
    detailsToShow = extractStringLikeSubset(objDetails as Record<string, unknown>);
  } else { detailsToShow = { '(value)': objDetails }; }

  const hasObjDetails = detailsToShow && Object.keys(detailsToShow).length > 0;

  if (!hasObjDetails) return null;

  const normalizedEntries = Object.entries(detailsToShow)
    .filter(([field]) => field != null && String(field).trim() !== '')
    .map(([field, value]) => [field, value ?? null]);

  const PROPERTY_PRIORITY: string[] = [
    'id', '_hid', '_viewPhase',
    'activeViewStatus', 'viewStatus',
    'styleKey',
    'includeInLayout', 'visible', 'opacity', 'translation', 'clippingRect', 'scale', 'scaleRotateCenter', 'width', 'height', 'state'
  ];
  const priorityIndex = new Map<string, number>(PROPERTY_PRIORITY.map((k, i) => [k, i]));

  const sortedData = normalizedEntries.sort((a, b) => {
    const keyA = String(a[0]);
    const keyB = String(b[0]);
    const idxA = priorityIndex.get(keyA);
    const idxB = priorityIndex.get(keyB);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return keyA.localeCompare(keyB);
  });

  const trimmedFilter = filter.trim().toLowerCase();
  const filteredData = trimmedFilter
    ? sortedData.filter(([field]) => String(field).toLowerCase().includes(trimmedFilter))
    : sortedData;

  return (
    <>
      <Breadcrumbs headerHeight={headerHeight} scrollToTop={scrollToTop} filter={filter} onFilterChange={setFilter} />
      <FieldValueTable
        items={filteredData.map(([field, value]) => ({ field: String(field), value }))}
        onChange={onChange}
        fieldErrors={fieldErrors}
      />
    </>
  );
};

export default ObjectPropertiesComponent;
