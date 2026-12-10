import { useState, type FC, useRef } from 'react';
import type { ErrorItemType } from '../../types/store';
import { useSettingsStore } from '../../store/settings-store';

type ErrorDetailsComponentProps = {
  elementErrors: ErrorItemType[];
};

// Helper function to normalize stack trace to always be an array
const normalizeStackTrace = (stack: string | string[] | undefined): string[] => {
  if (Array.isArray(stack)) {
    return stack;
  }
  if (typeof stack === 'string') {
    return stack.split('\n').filter(line => line.trim().length > 0);
  }
  return [];
};

const ErrorDetailsComponent: FC<ErrorDetailsComponentProps> = ({ elementErrors }) => {
  const [selectedError, setSelectedError] = useState<ErrorItemType | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const editorProtocol = useSettingsStore((s) => s.editorProtocol);
  const projectSourcePath = useSettingsStore((s) => s.projectSourcePath);

  const handleOpenDialog = (error: ErrorItemType) => {
    setSelectedError(error);
    dialogRef.current?.showModal();
  };

  const handleCloseDialog = () => {
    setSelectedError(null);
    dialogRef.current?.close();
  };

  return (
    <>
      {elementErrors.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-6 h-6 bg-red-500/30 border border-red-500/60 rounded-md flex items-center justify-center">
              <span className="text-red-400 text-sm">⚠</span>
            </div>
            <span className="text-gray-300 font-semibold">Element Errors</span>
          </div>
          <div className="space-y-3">
            {elementErrors.map((error, idx) => {
              const normalizedStack = normalizeStackTrace(error?.error?.stack);
              return (
                <div key={normalizedStack.join('') + idx} className="border border-red-500/40 rounded-xl p-4 bg-red-950/20 backdrop-blur-sm">
                  <div className="text-gray-200 mb-3 text-sm whitespace-pre-wrap leading-relaxed">
                    <span className="text-red-300 font-medium">Message:</span> {error?.error?.message}
                  </div>
                  <button
                    onClick={() => handleOpenDialog(error)}
                    className="px-3 py-2 bg-gray-800/80 text-red-300 rounded-lg hover:bg-gray-700/80 hover:text-red-200 transition-all duration-200 border border-gray-600/50 hover:border-red-400/50 cursor-pointer text-sm font-medium"
                    title="Click to open error details"
                  >
                    View Details
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <dialog
        ref={dialogRef}
        id={'error-details ' + normalizeStackTrace(selectedError?.error?.stack).join('')}
        style={{
          position: 'fixed',
          top: '100px',
          left: '50%',
          transform: 'translateX(-50%)',
          margin: 0,
          zIndex: 1000,
          borderRadius: '10px',
        }}
      >
        <div className="w-[80vw] max-h-[80vh] overflow-y-auto bg-gray-800 backdrop-blur-sm border border-red-400 rounded-xl p-6 shadow-lg">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-lg font-semibold text-red-200">Error Details</h3>
            <button onClick={handleCloseDialog} className="w-8 h-8 bg-gray-700/80 text-gray-300 rounded-lg hover:bg-red-800/60 hover:text-red-200 transition-all duration-200 border border-gray-600/60 hover:border-red-400/50 cursor-pointer flex items-center justify-center text-lg font-medium">
              ×
            </button>
          </div>
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3 bg-red-900/20 border border-red-500/30 rounded-lg">
              <span className="text-gray-300 font-semibold">Error Type:</span>
              <span className="text-red-200 font-medium">{selectedError?.errorType}</span>
            </div>
            <div className="space-y-2">
              <span className="text-gray-300 font-semibold">Message:</span>
              <div className="bg-red-900/20 border border-red-500/30 rounded-lg p-4">
                <pre className="text-sm text-gray-200 leading-relaxed whitespace-pre-wrap">
                  {selectedError?.error?.message}
                </pre>
              </div>
            </div>
            <div className="space-y-2">
              <span className="text-gray-300 font-semibold">Stack Trace:</span>
              <div className="bg-red-900/20 border border-red-500/30 rounded-lg overflow-hidden">
                {(() => {
                  const stackLines = normalizeStackTrace(selectedError?.error?.stack);
                  if (stackLines.length === 0) {
                    return (
                      <div className="p-4">
                        <span className="text-gray-400 italic">No stack trace available</span>
                      </div>
                    );
                  }
                  return stackLines.map((stack, idx) => (
                    <div key={idx} className="border-b border-red-500/10 last:border-b-0">
                      <pre className="text-sm text-gray-200 p-4 whitespace-pre-wrap leading-relaxed">
                        {renderStackLine(stack, editorProtocol, projectSourcePath)}
                      </pre>
                    </div>
                  ));
                })()}
              </div>
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
};

export default ErrorDetailsComponent;

/**
 * Matches file references in stack trace lines:
 * - HTTP URLs from Vite: http://localhost:5170/src/foo/bar.ts:123:45
 * - Root-relative paths (common in devtools / some engines): /src/foo/bar.ts:123:45
 * - Existing editor protocol URLs: vscode://file//path/to/file.ts:1:2
 */
const HTTP_FILE_REF_REGEX = /(https?:\/\/[^/]+)(\/[^\s):]+\.(?:ts|tsx|js|jsx|mjs)):(\d+):(\d+)/g;
/** Paths starting with / (e.g. /src/...) inside parentheses in stack frames */
const ROOT_RELATIVE_FILE_REF_REGEX = /(\/[^\s):]+\.(?:ts|tsx|js|jsx|mjs)):(\d+):(\d+)/g;
const EDITOR_PROTOCOL_REGEX = /((?:vscode|cursor):\/\/file\/\/[^\s)]+)/g;

function buildEditorFileUrl(
  editorProtocol: 'cursor' | 'vscode',
  projectSourcePath: string,
  filePath: string,
  lineNum: string,
  colNum: string
): string {
  const root = projectSourcePath.replace(/\/$/, '');
  const rel = filePath.startsWith('/') ? filePath : `/${filePath}`;
  const absPath = `${root}${rel}`;
  return `${editorProtocol}://file/${absPath}:${lineNum}:${colNum}`;
}

function renderStackLine(line: string, editorProtocol: 'cursor' | 'vscode', projectSourcePath: string) {
  EDITOR_PROTOCOL_REGEX.lastIndex = 0;
  if (EDITOR_PROTOCOL_REGEX.test(line)) {
    EDITOR_PROTOCOL_REGEX.lastIndex = 0;
    const parts = line.split(EDITOR_PROTOCOL_REGEX);
    return parts.map((part, index) => {
      EDITOR_PROTOCOL_REGEX.lastIndex = 0;
      if (EDITOR_PROTOCOL_REGEX.test(part)) {
        const editorLabel = part.startsWith('cursor://') ? 'Cursor' : 'VS Code';
        return (
          <button
            key={index}
            onClick={() => window.open(part, '_blank')}
            className="inline-block text-cyan-400 hover:text-cyan-300 underline cursor-pointer font-mono text-left transition-colors duration-200"
            title={`Click to open in ${editorLabel}`}
          >
            {part}
          </button>
        );
      }
      return <span key={index}>{part}</span>;
    });
  }

  const renderMatches = (
    regex: RegExp,
    getParts: (m: RegExpExecArray) => { filePath: string; lineNum: string; colNum: string },
    getBrowserUrl: (m: RegExpExecArray) => string | undefined
  ): React.ReactNode[] | null => {
    regex.lastIndex = 0;
    if (!regex.test(line)) {
      return null;
    }
    regex.lastIndex = 0;
    const elements: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        elements.push(<span key={`t-${lastIndex}`}>{line.slice(lastIndex, match.index)}</span>);
      }

      const { filePath, lineNum, colNum } = getParts(match);
      const displayText = `${filePath}:${lineNum}:${colNum}`;
      const editorLabel = editorProtocol === 'cursor' ? 'Cursor' : 'VS Code';

      if (projectSourcePath) {
        const editorUrl = buildEditorFileUrl(editorProtocol, projectSourcePath, filePath, lineNum, colNum);
        elements.push(
          <button
            key={`l-${match.index}`}
            onClick={() => window.open(editorUrl, '_blank')}
            className="inline-block text-cyan-400 hover:text-cyan-300 underline cursor-pointer font-mono text-left transition-colors duration-200"
            title={`Click to open in ${editorLabel}`}
          >
            {displayText}
          </button>
        );
      } else {
        const browserUrl = getBrowserUrl(match);
        elements.push(
          <button
            key={`l-${match.index}`}
            onClick={() => (browserUrl ? window.open(browserUrl, '_blank') : undefined)}
            className="inline-block text-cyan-400 hover:text-cyan-300 underline cursor-pointer font-mono text-left transition-colors duration-200"
            title={
              browserUrl
                ? 'Click to open in browser (set Project Source Path in settings for editor links)'
                : 'Set Project Source Path in settings to open this file in your editor'
            }
          >
            {displayText}
          </button>
        );
      }

      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < line.length) {
      elements.push(<span key={`t-${lastIndex}`}>{line.slice(lastIndex)}</span>);
    }

    return elements;
  };

  HTTP_FILE_REF_REGEX.lastIndex = 0;
  const httpResult = renderMatches(
    HTTP_FILE_REF_REGEX,
    (m) => ({ filePath: m[2], lineNum: m[3], colNum: m[4] }),
    (m) => m[0]
  );
  if (httpResult) {
    return httpResult;
  }

  ROOT_RELATIVE_FILE_REF_REGEX.lastIndex = 0;
  const rootResult = renderMatches(
    ROOT_RELATIVE_FILE_REF_REGEX,
    (m) => ({ filePath: m[1], lineNum: m[2], colNum: m[3] }),
    () => undefined
  );
  if (rootResult) {
    return rootResult;
  }

  return <span>{line}</span>;
}
