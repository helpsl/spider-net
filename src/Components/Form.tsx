import React, { CSSProperties } from 'react';
import './Form.scss';

export default function Form({children, style}:React.PropsWithChildren<{ style?: CSSProperties }>) {
  return (
    <form className="Form" style={style} onSubmit={(e)=>{e.preventDefault();}}>
      {children}
    </form>
  );
}
