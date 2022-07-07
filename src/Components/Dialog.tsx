import { useState } from 'react';
import './Dialog.scss';

interface DialogProps {
  header?: React.ReactNode;
}

export default function Dialog(props: React.PropsWithChildren<DialogProps>) {
  const [pos, setPos] = useState<readonly [number, number]>([0, 0]);
  const [dragOffset, setDrag] = useState<null | (readonly [number, number])>(null);
  return <div className="Dialog" style={{ transform: `translate3d(${pos[0]}px, ${pos[1]}px, 0px)` }}>
    <header
      className="titlebar"
      onPointerDown={(ev) => {
        setDrag([
          ev.pageX - pos[0],
          ev.pageY - pos[1]
        ]);
      }}
      onPointerMove={(ev) => {
        if (dragOffset) {
          setPos([
            ev.pageX - dragOffset[0],
            ev.pageY - dragOffset[1]
          ]);
          ev.preventDefault();
        }
      }}
      onPointerUp={() => {
        setDrag(null);
      }}
    >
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
