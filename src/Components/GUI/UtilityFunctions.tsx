import React, { ForwardedRef } from 'react';
import type { DataType } from 'csstype';

export type ChildrenOfType<T> = React.ReactElement<T> | React.ReactElement<T>[];
export type DrawCB = (ctx: CanvasRenderingContext2D) => void;
export type CanvasColor = (string & {}) | DataType.NamedColor | CanvasGradient | CanvasPattern;

export function SetReference<T>(ref: Exclude<ForwardedRef<T>, null>, value: T) {
  if (typeof ref === 'function')
    ref(value);
  else
    ref.current = value;
}
