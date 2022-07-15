import React from 'react';
import { useCallback } from 'react';
import './Canvas.scss';

type ChildrenOfType<T> = React.ReactElement<T> | React.ReactElement<T>[];

type DrawCB = (ctx: CanvasRenderingContext2D, rect: [number, number, number, number]) => void;

function GUI(props: { setDrawCB: (cb: DrawCB) => void, children?: ChildrenOfType<typeof GUI>; }) {
  const drawCB: DrawCB[] = [];

  const onDraw = useCallback((ctx: CanvasRenderingContext2D, rect: [number, number, number, number]) => {
    ctx.fillRect(...rect);

    
    for (const child of drawCB)
      child(ctx, rect);
  }, [props.children]);

  return <>{React.Children.map<any, typeof GUI>(props.children, c => (
    React.cloneElement(c)
  ))}</>
}

export default function Canvas(props: { children?: ChildrenOfType<typeof GUI>; }) {
  return (
    <div className="Canvas">
      <canvas>{props.children}</canvas>
    </div>
  );
}

function test() {
  return <Canvas>
    <GUI>
      <GUI/>
      <GUI/>
    </GUI>
  </Canvas>;
}