import { type FC } from 'react';
import CustomInput from '../shared/CustomInput';
import CustomCheckbox from '../shared/CustomCheckbox';
import StyleKeyInput from '../shared/StyleKeyInput';
import PkgPathInput from '../shared/PkgPathInput';
import ColorPicker from './ColorPickerComponent';
import NumberInputComponent from './NumberInputComponent';
import TranslationInput from './TranslationInput';
import ClipRectInput from './ClipRectInput';
import NumericArrayInput, {
  SCALE_RESET,
  SCALE_ROTATE_CENTER_RESET,
} from './NumericArrayInput';
import PkgUrlPreview from './PkgUrlPreview';
import JsonEditValue from './JsonEditValue';
import Tooltip from '../shared/Tooltip';
import { useElementPropertiesStore } from '../../store/elementProperties-store';
import { usePkgAssetBaseOrigin } from '../../hooks/usePkgAssetBaseOrigin';
import { isPkgAssetPath } from '../../utils/pkgUrlUtils';

const STYLE_KEY_FIELDS = new Set([
  'styleKey', 'fontKey', 'fontStyleKey', 'titleFontKey',
  'iconStyleKey', 'labelStyleKey', 'settingsKey',
  'cellSettingsKey', 'loadingCellStyleKey', 'fragmentStyleKey',
  'maskSettingsKey', 'transitionStyleKey',
  'letterFontStyleKey', 'numberFontStyleKey',
]);

// Helper: check if value is integer color (ARGB from SG nodes)
const isIntegerColor = (value: unknown, field: string): boolean => {
  if (typeof value !== "number") return false;
  const colorFields = ["color", "bgcolor", "blendcolor", "textcolor", "backgroundcolor", "fillcolor", "strokecolor"];
  return colorFields.some(n => field.toLowerCase().includes(n));
};

// Convert integer ARGB to hex
const integerToHexColor = (v: number): string => {
  const u = v >>> 0;
  const r = (u >> 16) & 0xFF, g = (u >> 8) & 0xFF, b = u & 0xFF;
  return "#" + [r,g,b].map(x => x.toString(16).padStart(2,"0")).join("");
};

// Convert hex to integer ARGB
const hexColorToInteger = (hex: string): number => {
  const c = hex.replace("#","");
  const r = parseInt(c.substring(0,2),16), g = parseInt(c.substring(2,4),16), b = parseInt(c.substring(4,6),16);
  return ((0xFF << 24) | (r << 16) | (g << 8) | b) >> 0;
};


type RenderObjValueProps = {
  value: unknown;
  field: string;
  onChange: (field: string, value: unknown) => void;
  /** When set, URI preview tooltip is omitted so the property-sheet error tooltip is not nested. */
  propertyErrorMessage?: string;
};

const RenderObjValue: FC<RenderObjValueProps> = ({ value, field, onChange, propertyErrorMessage }) => {
  const breadcrumbs = useElementPropertiesStore((state) => state.breadcrumbs);
  const addBreadcrumb = useElementPropertiesStore((state) => state.addBreadcrumb);
  const pkgAssetBaseOrigin = usePkgAssetBaseOrigin();

  const handleAddBreadcrumb = (key: string) => {
    if (breadcrumbs[breadcrumbs.length - 1] === key) return;

    addBreadcrumb(key);
  };

  // Helper function to check if a value is a valid RGB color
  const isRgbColor = (value: unknown): boolean => {
    if (typeof value !== 'string') return false;
    const hexColorRegex = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;
    return hexColorRegex.test(value);
  };

  const isBoolean = typeof value === 'boolean';

  const handleInputChange = (inputValue: string) => {
    // Convert the string input back to the original type
    let convertedValue: unknown = inputValue;

    if (typeof value === 'number') {
      convertedValue = Number(inputValue);
    } else if (typeof value === 'boolean') {
      convertedValue = inputValue === 'true';
    }

    onChange(field, convertedValue);
  };

  if (isBoolean) {
    return (
      <CustomCheckbox
        value={Boolean(value)}
        field={field}
        onChange={onChange}
      />
    );
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return (
        <JsonEditValue
          value={value}
          field={field}
          onChange={onChange}
          displayText="[ ]"
        />
      );
    }

    // Special case: translation as x, y inputs with drag handle
    if (
      field === 'translation' &&
      value.length >= 2 &&
      value.every((v) => typeof v === 'number')
    ) {
      return (
        <TranslationInput
          value={value as number[]}
          field={field}
          onChange={onChange}
        />
      );
    }

    // Special case: clipping rect as x, y, w, h
    const isClipField = /clip(ping)?rect/i.test(field);
    if (
      isClipField &&
      value.length >= 4 &&
      value.every((v) => typeof v === 'number')
    ) {
      return (
        <ClipRectInput value={value} field={field} onChange={onChange} />
      );
    }

    // scale / scaleRotateCenter — [sx, sy] and pivot [x, y] (BaseView layoutState)
    if (
      (field === 'scale' || field === 'scaleRotateCenter') &&
      value.length >= 2 &&
      value.every((v) => typeof v === 'number')
    ) {
      const isScale = field === 'scale';
      return (
        <NumericArrayInput
          value={value as number[]}
          field={field}
          onChange={onChange}
          labels={['x', 'y']}
          reset={isScale ? SCALE_RESET : SCALE_ROTATE_CENTER_RESET}
          manualHint={isScale ? '1, 1' : '0, 0'}
          dragSensitivity={isScale ? 0.02 : 1}
          step={isScale ? 0.01 : 1}
        />
      );
    }

    // Array of primitives or complex array: double-click to edit as JSON
    const displayText = value.every((v) => typeof v === 'string' || typeof v === 'number')
      ? `[${value.map((v) => String(v)).join(', ')}]`
      : '[…]';
    return (
      <div className="flex items-baseline gap-2">
        <JsonEditValue
          value={value}
          field={field}
          onChange={onChange}
          displayText={displayText}
        />
        <Tooltip content="View array" className="w-fit">
          <button
            type="button"
            className="text-blue-400 cursor-pointer hover:text-blue-500 text-xl px-0.5"
            onClick={() => handleAddBreadcrumb(field)}
          >
            …
          </button>
        </Tooltip>
      </div>
    );
  }

  if (typeof value === 'object' && value !== null) {
    // Special case: clipping rect as object { x, y, width, height }
    const isClipField = /clip(ping)?rect/i.test(field);
    const obj = value as Record<string, unknown>;
    const hasRectKeys =
      ('x' in obj || '0' in obj) &&
      ('y' in obj || '1' in obj) &&
      ('width' in obj || 'w' in obj || '2' in obj) &&
      ('height' in obj || 'h' in obj || '3' in obj);
    if (isClipField && hasRectKeys) {
      return (
        <ClipRectInput value={value} field={field} onChange={onChange} />
      );
    }

    const cacheKey = (value as { _cacheKey: string })?._cacheKey;
    const displayText = Object.keys(value).length === 0
      ? '{}'
      : (cacheKey || 'View Object');

    return (
      <div className="flex items-baseline gap-2">
        <JsonEditValue
          value={value}
          field={field}
          onChange={onChange}
          displayText={displayText}
        />
        {Object.keys(value).length > 0 && (
          <Tooltip content="View object" className="w-fit">
            <button
              type="button"
              className="text-blue-400 cursor-pointer hover:text-blue-500 text-xl px-0.5"
              onClick={() => handleAddBreadcrumb(field)}
            >
              …
            </button>
          </Tooltip>
        )}
      </div>
    );
  }

  // Check if value is a roSGNode reference string (e.g., "<roSGNode:Font>")
  if (typeof value === 'string' && value.match(/^<roSGNode:[^>]+>$/)) {
    const nodeType = value.match(/<roSGNode:([^>]+)>/)?.[1] || 'Object';
    const isFontNode = nodeType.toLowerCase().includes('font');
    
    return (
      <button
        className="text-blue-400 underline cursor-pointer hover:text-blue-500 flex items-center gap-1"
        onClick={() => handleAddBreadcrumb(field)}
      >
        {isFontNode && (
          <svg 
            className="w-4 h-4" 
            fill="none" 
            stroke="currentColor" 
            viewBox="0 0 24 24"
          >
            <path 
              strokeLinecap="round" 
              strokeLinejoin="round" 
              strokeWidth={2} 
              d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" 
            />
          </svg>
        )}
        {value}
      </button>
    );
  }

  // Render input with color preview if it's a color value
  if (isRgbColor(value)) {
    return <ColorPicker value={String(value)} onChange={onChange} field={field} />;
  }

  // Integer color (ARGB from SG nodes)
  if (isIntegerColor(value, field)) {
    const hex = integerToHexColor(value as number);
    return <ColorPicker value={hex} onChange={(f, v) => onChange(f, hexColorToInteger(v))} field={field} />;
  }

  // ViewStatus dropdown for activeViewStatus / viewStatus
  const VIEW_STATUS_OPTIONS = [
    'None', 'normal', 'focused', 'focusFootprint',
    'selected', 'disabled', 'error', 'focusSelected'
  ];
  const isViewStatusField = /^(activeViewStatus|viewStatus)$/i.test(field);
  if (isViewStatusField && typeof value === 'string') {
    const currentVal = String(value);
    const options = VIEW_STATUS_OPTIONS.includes(currentVal)
      ? VIEW_STATUS_OPTIONS
      : [currentVal, ...VIEW_STATUS_OPTIONS];
    return (
      <select
        value={currentVal}
        onChange={(e) => onChange(field, e.target.value)}
        className="w-full p-1 text-left text-gray-100 bg-gray-600 border border-gray-500 rounded outline-none focus:ring-2 focus:ring-cyan-500 cursor-pointer"
        aria-label={field}
      >
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    );
  }

  // ViewPhase enum combobox for Hosanna views
  if (field === '_viewPhase' && (typeof value === 'number' || typeof value === 'string')) {
    const VIEW_PHASE_OPTIONS: { value: number; label: string }[] = [
      { value: 0, label: 'Initial' },
      { value: 1, label: 'Pending' },
      { value: 2, label: 'Mounted' },
      { value: 3, label: 'Unmounted' },
      { value: 4, label: 'Hibernating' },
    ];
    const numVal = typeof value === 'string' ? parseInt(value, 10) : value;
    const currentVal = Number.isFinite(numVal) ? numVal : 0;
    return (
      <select
        value={currentVal}
        onChange={(e) => onChange(field, parseInt(e.target.value, 10))}
        className="w-full p-1 text-left text-gray-100 bg-gray-600 border border-gray-500 rounded outline-none focus:ring-2 focus:ring-cyan-500 cursor-pointer"
        aria-label="View phase"
      >
        {VIEW_PHASE_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    );
  }

  if (typeof value === 'number') {
    const isOpacity = field.toLowerCase() === 'opacity';
    const opacityProps = isOpacity
      ? { min: 0, max: 1, step: 0.01, dragSensitivity: 0.01 }
      : {};
    return (
      <NumberInputComponent
        value={value}
        onChange={onChange}
        field={field}
        {...opacityProps}
      />
    );
  }

  if (typeof value === 'string' && STYLE_KEY_FIELDS.has(field)) {
    return <StyleKeyInput value={String(value)} field={field} onChange={onChange} />;
  }

  if (typeof value === 'string') {
    const strVal: string = value;
    const isHttpUrl = strVal.startsWith('http://') || strVal.startsWith('https://');
    const startsWithPkg = strVal.toLowerCase().startsWith('pkg');
    const pkgLike =
      startsWithPkg || isPkgAssetPath(strVal) || String(field).toLowerCase().endsWith('uri');
    const usePkgCompletion = !isHttpUrl && pkgLike;
    if (usePkgCompletion) {
      const pkgInput = (
        <PkgPathInput
          key={`${field}-${strVal}`}
          value={strVal}
          field={field}
          onChange={onChange}
          baseOrigin={pkgAssetBaseOrigin}
        />
      );
      if (isPkgAssetPath(strVal) && pkgAssetBaseOrigin) {
        return (
          <PkgUrlPreview pkgPath={strVal} baseOrigin={pkgAssetBaseOrigin} className="inline-flex w-full">
            {pkgInput}
          </PkgUrlPreview>
        );
      }
      return pkgInput;
    }
  }

  // Higher contrast for id/_hid values so they don't blend into the background
  const isIdField = field === 'id' || field === '_hid';

  const input = (
    <CustomInput
      key={`${field}-${value}`}
      value={String(value)}
      onChange={handleInputChange}
      className={
        isIdField
          ? 'w-full border-none focus:border-none focus:ring-0 focus:outline-none text-cyan-200 font-mono'
          : 'w-full border-none focus:border-none focus:ring-0 focus:outline-none'
      }
    />
  );

  const isUriLikePropertyField = field.toLowerCase().endsWith('uri');
  if (
    isUriLikePropertyField &&
    typeof value === 'string' &&
    (value.startsWith('http://') || value.startsWith('https://'))
  ) {
    if (propertyErrorMessage) {
      return input;
    }
    return (
      <Tooltip content={value} className="inline-flex w-full max-w-full" maxCh={64}>
        {input}
      </Tooltip>
    );
  }

  return input;
};

export default RenderObjValue;
