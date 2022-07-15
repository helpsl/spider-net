import { useEffect, useRef, useState } from 'react';
import './Dialog.scss';

interface DialogProps {
  header?: React.ReactNode;
}

export default function Dialog(props: React.PropsWithChildren<DialogProps>) {
  const [pos, setPos] = useState<readonly [number, number]>([0, 0]);
  const [depth, setDepth] = useState<number>(0);
  const headerRef = useRef<HTMLHeadElement>(null);

  useEffect(() => {
    const target = headerRef;

    if (target instanceof HTMLHeadElement) {

      let dragOffset: null | (readonly [number, number]) = null;

      onpointermove = (ev) => {
        if (target.hasPointerCapture(ev.pointerId) && dragOffset) {
          const delta = [
            ev.pageX - dragOffset[0],
            ev.pageY - dragOffset[1],
          ];
          dragOffset = [ev.pageX, ev.pageY];

          if (ev.buttons & (1 << 1)) {
            setDepth(d => d + ev.movementY);
          } else {
            setPos(pos => [
              pos[0] + delta[0],
              pos[1] + delta[1]
            ]);
          }
        }
      };

      target.onpointerdown = (ev) => {
        dragOffset = [ev.pageX, ev.pageY];
        target.setPointerCapture(ev.pointerId);
        ev.preventDefault();
      };

      onpointerup = (ev) => {
        dragOffset = null;
        target.releasePointerCapture(ev.pointerId);
        ev.preventDefault();
      };

      return () => {
        onpointermove = null;
        onpointerdown = null;
        onpointerup = null;
      };
    }
  }, [headerRef]);

  return <div className="Dialog" style={{ transform: `translate3d(${pos[0]}px, ${pos[1]}px, ${depth}px)` }}>
    <header className="titlebar" ref={headerRef}>
      <div className="content">{props.header}</div>
      <div className="controls">
        <button name="Rollup" />
        <button name="Min" />
        <button name="Max" />
        <button name="Close" />
      </div>
    </header>
    <div className="container">
      {props.children}
    </div>
  </div>;
}
