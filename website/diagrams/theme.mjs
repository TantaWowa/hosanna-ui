export const CANVAS_WIDTH = 1200;

export const diagramThemes = {
  light: {
    mode: 'light',
    background: '#f8f6fb',
    surface: '#ffffff',
    surfaceRaised: '#f3eef8',
    text: '#21162c',
    muted: '#665c70',
    quiet: '#695d74',
    line: '#d8c8e6',
    lineStrong: '#9d76bc',
    primary: '#7d24d3',
    primarySoft: '#eee3f8',
    secondary: '#b52690',
    secondarySoft: '#f8e5f3',
    info: '#2367a5',
    infoSoft: '#e2f0fb',
    success: '#27724b',
    successSoft: '#e1f2e8',
    warning: '#8a5b00',
    warningSoft: '#fbefcf',
    danger: '#a13245',
    dangerSoft: '#f8e3e7',
    shadow: '#3622471f',
  },
  dark: {
    mode: 'dark',
    background: '#0c0b1a',
    surface: '#151423',
    surfaceRaised: '#1d1a30',
    text: '#fafafc',
    muted: '#c7c1d0',
    quiet: '#aaa4b7',
    line: '#4c3c67',
    lineStrong: '#8d68b5',
    primary: '#bf92ff',
    primarySoft: '#2b2140',
    secondary: '#e878cf',
    secondarySoft: '#382039',
    info: '#8ec8ff',
    infoSoft: '#172c43',
    success: '#88d7ad',
    successSoft: '#173527',
    warning: '#f4cd73',
    warningSoft: '#392e18',
    danger: '#ff9aaa',
    dangerSoft: '#3b2028',
    shadow: '#03030766',
  },
};

export function roleColors(theme, role = 'neutral') {
  const roles = {
    neutral: {
      fill: theme.surface,
      stroke: theme.line,
      accent: theme.lineStrong,
    },
    primary: {
      fill: theme.primarySoft,
      stroke: theme.primary,
      accent: theme.primary,
    },
    secondary: {
      fill: theme.secondarySoft,
      stroke: theme.secondary,
      accent: theme.secondary,
    },
    info: {
      fill: theme.infoSoft,
      stroke: theme.info,
      accent: theme.info,
    },
    success: {
      fill: theme.successSoft,
      stroke: theme.success,
      accent: theme.success,
    },
    warning: {
      fill: theme.warningSoft,
      stroke: theme.warning,
      accent: theme.warning,
    },
    danger: {
      fill: theme.dangerSoft,
      stroke: theme.danger,
      accent: theme.danger,
    },
  };

  return roles[role] ?? roles.neutral;
}
