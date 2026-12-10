

/* eslint-disable */
import { ButtonView } from './Button';
import { ViewEventHandler } from '../lib/view-api';
import { ButtonEvent } from './Button';
import { FocusChildChangeEvent, ViewStruct, ViewState } from '../lib/view-api';
import { AppUtils } from '../../../hosanna-bridge-lib/AppUtils';
import { IInstancePool } from '../../hosanna-api';
import { hs_struct } from '../../lib/struct-decorators';



export class _ButtonViewStruct<T extends ButtonState> extends ViewStruct<T> {
  __viewClassName = 'ButtonView';
    text(text: any) {
    this.state.text = text;
    return this;
  }
  isActive(isActive: any) {
    this.state.isActive = isActive;
    return this;
  }
  isSelected(isSelected: any) {
    this.state.isSelected = isSelected;
    return this;
  }
  collapsed(collapsed: any) {
    this.state.collapsed = collapsed;
    return this;
  }
  expandOnFocus(expandOnFocus: any) {
    this.state.expandOnFocus = expandOnFocus;
    return this;
  }
  iconUri(iconUri: any) {
    this.state.iconUri = iconUri;
    return this;
  }
  color(color: any) {
    this.state.color = color;
    return this;
  }
  backgroundColor(backgroundColor: any) {
    this.state.backgroundColor = backgroundColor;
    return this;
  }
  iconColor(iconColor: any) {
    this.state.iconColor = iconColor;
    return this;
  }
  titleFontKey(titleFontKey: any) {
    this.state.titleFontKey = titleFontKey;
    return this;
  }
  width(width: any) {
    this.state.width = width;
    return this;
  }
  height(height: any) {
    this.state.height = height;
    return this;
  }
  iconStyleKey(iconStyleKey: any) {
    this.state.iconStyleKey = iconStyleKey;
    return this;
  }
  isFocused(isFocused: any) {
    this.state.isFocused = isFocused;
    return this;
  }
  onClick(onClick: ViewEventHandler<ButtonEvent>) {
    this.state.onClick = onClick;
    return this;
  }
  backgroundUri(backgroundUri: any) {
    this.state.backgroundUri = backgroundUri;
    return this;
  }
  labelOpacity(labelOpacity: any) {
    this.state.labelOpacity = labelOpacity;
    return this;
  }
  override createHosannaView(): any {
    const view = AppUtils.resolve<IInstancePool>('instancePool').get('ButtonView', ButtonView);
    return view;
  }
}

@hs_struct("ButtonViewStruct")
export class ButtonViewStruct extends _ButtonViewStruct<ButtonState> {
}


export function Button(state?: ButtonState): ButtonViewStruct {
  const struct = AppUtils.resolve<IInstancePool>('instancePool').get<ButtonViewStruct>('ButtonViewStruct', ButtonViewStruct);
  struct.setState(state as any);
  return struct;
}

export interface ButtonState extends ViewState {
  text?: string;
  isActive?: boolean;
  isSelected?: boolean;
  collapsed?: boolean;
  expandOnFocus?: boolean;
  iconUri?: string;
  color?: string;
  backgroundColor?: string;
  iconColor?: string;
  titleFontKey?: string;
  width?: number;
  height?: number;
  iconStyleKey?: string;
  isFocused?: boolean;
  onClick?: ViewEventHandler<ButtonEvent>;
  backgroundUri?: string;
  labelOpacity?: number;
}
