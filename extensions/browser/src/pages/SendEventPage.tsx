import type { FC } from 'react';
import { useState } from 'react';
import { useEventsStore } from '../store/events-store';
import { sendMessageToServer } from '../utils/socketUtils';
import { toast } from 'react-hot-toast';
import { WebSocketMessageEnum, type CustomEvent } from '../types';

type SendSectionTab = 'events' | 'commands';

// Pre-defined hosanna commands (sent as roInputEvent with mediaType: hosannaCommand)
const HOSANNA_COMMANDS: { id: string; label: string; full?: boolean }[] = [
  { id: 'showFocusedHSNode', label: 'Show focused HS node' },
  { id: 'showFocusedSGNode', label: 'Show focused SG node' },
  { id: 'restoreLostFocus', label: 'Restore lost focus' },
  { id: 'printHSTree', label: 'Print Hosanna tree' },
  { id: 'printHSTree', label: 'Print full Hosanna tree', full: true },
  { id: 'printSGTree', label: 'Print Scene Graph tree' },
  { id: 'printSGTree', label: 'Print full Scene Graph tree', full: true },
  { id: 'toggleFocusDebug', label: 'Toggle focus debug overlay' },
  { id: 'printFullTree', label: 'Print both Hosanna and SceneGraph trees' },
  { id: 'printFullTree', label: 'Print full both trees', full: true },
  { id: 'printPoolStats', label: 'Print node pool and instance pool counts' },
  { id: 'printViewsWithErrors', label: 'List views with registered errors' },
  { id: 'focusRoot', label: 'Move focus to the root view' },
  { id: 'dumpAppState', label: 'Print app state summary' },
  { id: 'clearViewsWithErrors', label: 'Clear views with errors from ViewManager' },
  { id: 'clearRegistry', label: 'Clear registry (and crash)' },
];

// Predefined custom events
const PREDEFINED_EVENTS: CustomEvent[] = [
  {
    type: 'roInputEvent',
    data: { mediaType: 'movie', contentId: 'program!en!381-383904' },
  },
  {
    type: 'roInputEvent',
    data: { mediaType: 'season', contentId: 'program!en!LRP' },
  },
  {
    type: 'roInputEvent',
    data: { mediaType: 'series', contentId: 'program!en!LRP' },
  },
  {
    type: 'roInputEvent',
    data: { mediaType: 'episode', contentId: 'program!en!LRP,episode!en!LRP00171' },
  },
  {
    type: 'roInputEvent',
    data: { mediaType: 'tvSpecial', contentId: 'program!en!LRP' },
  },
  {
    type: 'roInputEvent',
    data: { mediaType: 'live', contentId: 'canada' },
  },
  {
    type: 'roTextToSpeechEvent',
    data: { eventType: 0, id: 1 },
  },
  {
    type: 'roDeviceInfoEvent',
    data: { internetStatus: true, linkStatus: true, textToSpeechEnabled: true },
  },
];

const SendEventPage: FC = () => {
  const [sendSectionTab, setSendSectionTab] = useState<SendSectionTab>('commands');
  const [eventObj, setEventObj] = useState<CustomEvent>({
    type: 'roInputEvent',
    data: { mediaType: 'movie', contentId: 'program!en!381-383904' },
  });
  const [jsonInput, setJsonInput] = useState<string>(JSON.stringify(eventObj.data, null, 2));
  const [jsonError, setJsonError] = useState<string>('');
  const { eventHistory, addEventToHistory, clearHistory } = useEventsStore();

  const handleSendEvent = () => {
    if (!eventObj.type.trim()) {
      toast.error('Event type is required');
      return;
    }

    if (jsonError) {
      toast.error('Please fix JSON errors before sending');
      return;
    }

    sendMessageToServer(WebSocketMessageEnum.SendEvent, eventObj);

    addEventToHistory(eventObj);
  };

  const handleSendCommand = (cmd: { id: string; label: string; full?: boolean }) => {
    const data: Record<string, unknown> = { mediaType: 'hosannaCommand', contentId: cmd.id };
    if (cmd.full === true) {
      data.full = true;
    }
    const commandEvent: CustomEvent = {
      type: 'roInputEvent',
      data,
    };
    sendMessageToServer(WebSocketMessageEnum.SendEvent, commandEvent);
    addEventToHistory(commandEvent);
    toast.success(`Sent: ${cmd.label}`);
  };

  const handleJsonChange = (value: string) => {
    setJsonInput(value);
    setJsonError('');

    try {
      const parsedData = JSON.parse(value);
      setEventObj({ ...eventObj, data: parsedData });
    } catch {
      setJsonError('Invalid JSON format');
    }
  };

  const formatEventData = (data: unknown): string => {
    try {
      return JSON.stringify(data, null, 2);
    } catch {
      return String(data);
    }
  };

  return (
    <div className="flex flex-row w-full h-full">
      {/* Left Column - Form with sub-tabs */}
      <div className="w-1/2 min-w-0 box-border p-6 h-screen overflow-y-auto border-r bg-gray-700 border-gray-800">
        {/* Sub-tabs: Commands | Events */}
        <div className="flex gap-1 mb-4">
          <button
            onClick={() => setSendSectionTab('commands')}
            className={`px-4 py-2 rounded-t-md font-medium text-sm transition-colors cursor-pointer ${
              sendSectionTab === 'commands'
                ? 'bg-gray-800 text-cyan-400 border-b-2 border-cyan-500'
                : 'bg-gray-600 text-gray-300 hover:bg-gray-600/80'
            }`}
          >
            Commands
          </button>
          <button
            onClick={() => setSendSectionTab('events')}
            className={`px-4 py-2 rounded-t-md font-medium text-sm transition-colors cursor-pointer ${
              sendSectionTab === 'events'
                ? 'bg-gray-800 text-cyan-400 border-b-2 border-cyan-500'
                : 'bg-gray-600 text-gray-300 hover:bg-gray-600/80'
            }`}
          >
            Events
          </button>
        </div>

        {sendSectionTab === 'events' && (
          <>
            {/* Custom Event Form */}
            <div className="mb-6 p-4 bg-gray-800 rounded-lg">
              <h3 className="text-md font-medium mb-3 text-gray-300">Custom Event</h3>

              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1">Event Type</label>
                  <input
                    type="text"
                    value={eventObj.type}
                    onChange={(e) => setEventObj({ ...eventObj, type: e.target.value })}
                    placeholder="Enter event type"
                    className="w-full px-3 py-2 bg-gray-600 border border-gray-500 rounded-md text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1">Event Data (JSON)</label>
                  <textarea
                    value={jsonInput}
                    onChange={(e) => handleJsonChange(e.target.value)}
                    placeholder="Enter JSON data"
                    rows={6}
                    className={`w-full px-3 py-2 bg-gray-600 border rounded-md text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-cyan-500 font-mono text-sm ${
                      jsonError ? 'border-red-500' : 'border-gray-500'
                    }`}
                  />
                  {jsonError && <div className="text-red-400 text-sm mt-1">{jsonError}</div>}
                </div>

                <button
                  onClick={handleSendEvent}
                  className="w-full px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-medium rounded-md transition-colors cursor-pointer"
                >
                  Send Event
                </button>
              </div>
            </div>

            {/* Predefined Events */}
            <div className="p-4 bg-gray-800 rounded-lg">
              <h3 className="text-md font-medium mb-3 text-gray-300">Predefined Events</h3>
              <ul className="space-y-2">
                {PREDEFINED_EVENTS.map((event, index) => (
                  <li key={index} className="flex items-center justify-between p-3 bg-gray-700 rounded-md">
                    <div className="flex-1">
                      <p className="text-sm font-medium text-gray-200">{event.type}</p>
                      <p className="text-xs text-gray-400 break-all">{JSON.stringify(event.data)}</p>
                    </div>
                    <button
                      onClick={() => {
                        setEventObj(event);
                        setJsonInput(JSON.stringify(event.data, null, 2));
                        setJsonError('');
                      }}
                      className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded transition-colors cursor-pointer"
                    >
                      Choose
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}

        {sendSectionTab === 'commands' && (
          <div className="p-4 bg-gray-800 rounded-lg">
            <h3 className="text-md font-medium mb-3 text-gray-300">Commands</h3>
            <ul className="space-y-1.5">
              {HOSANNA_COMMANDS.map((cmd, idx) => (
                <li key={`${cmd.id}-${cmd.full ?? false}-${idx}`}>
                  <button
                    onClick={() => handleSendCommand(cmd)}
                    className="w-full px-3 py-2 text-left text-sm font-medium text-gray-200 hover:bg-cyan-600/80 hover:text-white border border-gray-600 hover:border-cyan-500 rounded-md transition-all cursor-pointer"
                  >
                    {cmd.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Right Column - Event History */}
      <div className="w-1/2 min-w-0 box-border p-6 h-screen overflow-y-auto bg-gray-700">
        <div className="flex items-center justify-end mb-3">
          <button
            onClick={clearHistory}
            className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white text-sm rounded transition-colors cursor-pointer"
          >
            Clear
          </button>
        </div>

        <ul className="space-y-3">
          {eventHistory.length === 0 ? (
            <li className="text-center text-gray-400 py-8">No events sent yet</li>
          ) : (
            eventHistory.map((event) => (
              <li key={event.id} className={`p-4 rounded-lg border bg-gray-800 border-gray-600`}>
                <div className="flex items-start justify-between mb-2">
                  <div className="flex-1">
                    <p className="text-sm font-medium text-gray-200">{event.type}</p>
                    <p className="text-xs text-gray-400">{event.timestamp.toLocaleTimeString()}</p>
                  </div>
                  <button
                    onClick={() => {
                      setEventObj({
                        type: event.type,
                        data: event.data as Record<string, unknown>,
                      });
                      setJsonInput(JSON.stringify(event.data as Record<string, unknown>, null, 2));
                      setJsonError('');
                    }}
                    className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded transition-colors cursor-pointer"
                  >
                    Choose
                  </button>
                </div>

                <div className="bg-gray-900 p-3 rounded text-xs font-mono text-gray-300 overflow-x-auto">
                  <pre>{formatEventData(event.data)}</pre>
                </div>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
};

export default SendEventPage;
