import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';

export function CoreSystemRigLayout(input: {
  title: string;
  summary: string;
  output: string;
  runLabel: string;
  onRun: () => void;
  onClear: () => void;
}): ViewStruct<ViewState> {
  const designWidth = readDesignWidth();
  const isCompact = designWidth <= 600;
  const contentWidth = Math.max(320, Math.min(1800, designWidth - (isCompact ? 32 : 120)));
  const runButtonWidth = isCompact ? Math.min(250, contentWidth - 112) : 360;
  const clearButtonWidth = isCompact ? 96 : 180;
  const buttonSpacing = isCompact ? 8 : 24;
  const outputFontKey = isCompact ? 'Medium,16' : undefined;
  const output = isCompact ? compactProbeOutput(input.output) : input.output;

  return VGroup([
    Label({ text: input.title, width: contentWidth }),
    Label({ text: input.summary, wrap: true, width: contentWidth }),
    Spacer({ height: 24 }),
    HGroup([
      Button({ text: input.runLabel, width: runButtonWidth, height: 50 }).isInitialFocus().onClick(input.onRun),
      Button({ text: 'Clear', width: clearButtonWidth, height: 50 }).onClick(input.onClear),
    ]).itemSpacing(buttonSpacing),
    Spacer({ height: 24 }),
    Label({ text: output, wrap: true, width: contentWidth, height: 620, maxLines: 24, fontKey: outputFontKey }),
  ]);
}

function readDesignWidth(): number {
  const value = (GetGlobalAA() as Record<string, unknown>).__hs_design_width;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 1920;
}

function compactProbeOutput(output: string): string {
  return output
    .replace(/notifications\.permission/g, 'notif.permission')
    .replace(/notifications\.remoteRegistration/g, 'notif.remoteReg')
    .replace(/nativeSheets\.actionSheet/g, 'sheets.action')
    .replace(/nativeSheets\.shareSheet/g, 'sheets.share')
    .replace(/casting\.airPlayPicker/g, 'cast.airPlay')
    .replace(/casting\.chromecastPicker/g, 'cast.chrome')
    .replace(/purchases\.productLookup/g, 'purchase.lookup')
    .replace(/auth\.webAuthSession/g, 'auth.web')
    .replace(/Remote notification registration/g, 'Remote registration')
    .replace(/Notification permission/g, 'Permission')
    .replace(/Native sheets manager/g, 'Sheets manager')
    .replace(/Cast availability/g, 'Availability')
    .replace(/Cast session state/g, 'Session state');
}
