const KEYBOARD_HISTORY_STORAGE_KEY = 'hosanna.web.sg.keyboardHistory';
const KEYBOARD_HISTORY_LIST_ID = 'hosanna-web-sg-keyboard-history';
const MAX_KEYBOARD_HISTORY_ENTRIES = 25;

interface KeyboardHistoryOptions {
  secure?: boolean;
}

export interface KeyboardHistoryBinding {
  dispose: () => void;
  commit: () => void;
  refresh: (options?: KeyboardHistoryOptions) => void;
}

export function bindKeyboardInputHistory(
  inputElement: HTMLInputElement,
  containerElement: HTMLElement,
  options: KeyboardHistoryOptions = {}
): KeyboardHistoryBinding {
  const listElement = document.createElement('datalist');
  listElement.id = KEYBOARD_HISTORY_LIST_ID;
  containerElement.appendChild(listElement);

  const refresh = (nextOptions: KeyboardHistoryOptions = options) => {
    if (nextOptions.secure) {
      inputElement.removeAttribute('list');
      listElement.replaceChildren();
      return;
    }

    inputElement.setAttribute('list', KEYBOARD_HISTORY_LIST_ID);
    renderHistory(listElement);
  };

  const commit = () => {
    if (options.secure) return;

    const value = inputElement.value.trim();
    if (!value) return;

    const history = readHistory();
    const nextHistory = [value, ...history.filter(item => item !== value)].slice(0, MAX_KEYBOARD_HISTORY_ENTRIES);
    writeHistory(nextHistory);
    renderHistory(listElement, nextHistory);
  };

  inputElement.addEventListener('change', commit);
  inputElement.addEventListener('blur', commit);
  refresh(options);

  return {
    dispose: () => {
      inputElement.removeEventListener('change', commit);
      inputElement.removeEventListener('blur', commit);
      listElement.remove();
    },
    commit,
    refresh: (nextOptions?: KeyboardHistoryOptions) => {
      if (nextOptions) {
        options.secure = nextOptions.secure;
      }
      refresh(options);
    },
  };
}

function readHistory(): string[] {
  try {
    const rawHistory = window.localStorage.getItem(KEYBOARD_HISTORY_STORAGE_KEY);
    if (!rawHistory) return [];

    const parsedHistory = JSON.parse(rawHistory);
    if (!Array.isArray(parsedHistory)) return [];

    return parsedHistory.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  } catch {
    return [];
  }
}

function writeHistory(history: string[]): void {
  try {
    window.localStorage.setItem(KEYBOARD_HISTORY_STORAGE_KEY, JSON.stringify(history));
  } catch {
    // Browser storage can be unavailable in private or restricted contexts.
  }
}

function renderHistory(listElement: HTMLDataListElement, history: string[] = readHistory()): void {
  listElement.replaceChildren();
  history.forEach(item => {
    const option = document.createElement('option');
    option.value = item;
    listElement.appendChild(option);
  });
}
