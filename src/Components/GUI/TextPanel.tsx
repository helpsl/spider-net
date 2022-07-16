import React, { useEffect, useRef } from 'react';
import { DrawCB, SetReference } from './UtilityFunctions';

interface BaseTextProps {
  text: string;
}

interface FillTextProps extends BaseTextProps { fillStyle?: string | CanvasGradient | CanvasPattern; }
interface StrokeTextProps extends BaseTextProps { strokeStyle: string | CanvasGradient | CanvasPattern; }

export type TextProps = Partial<Omit<CanvasTextDrawingStyles, 'textBaseline' | 'textAlign'>> & (FillTextProps | StrokeTextProps);

export default React.forwardRef<DrawCB, TextProps>((props, ref) => {
  const pRef = useRef<HTMLParagraphElement>(null);

  const font = props.font || '10px sans-serif';
  const direction = props.direction || 'inherit';

  useEffect(() => {
    const paragraphElement = pRef.current;
    if (ref && paragraphElement) {
      SetReference(ref, (ctx: CanvasRenderingContext2D) => {
        const dx = paragraphElement.offsetLeft;
        const dy = paragraphElement.offsetTop + paragraphElement.offsetHeight;
        const dw = paragraphElement.offsetWidth;

        ctx.font = font;
        ctx.direction = direction;
        ctx.textBaseline = 'ideographic';

        if ('strokeStyle' in props) {
          const prevStyle = ctx.strokeStyle;
          ctx.strokeStyle = props.strokeStyle;
          ctx.strokeText(props.text, dx, dy, dw);
          ctx.strokeStyle = prevStyle;
        }
        else {
          const prevStyle = ctx.fillStyle;
          ctx.fillStyle = props.fillStyle || 'black';
          ctx.fillText(props.text, dx, dy, dw);
          ctx.fillStyle = prevStyle;
        }
      })
    }
  }, [ref, direction, font, props]);

  //TODO set text to single line, or figure out how to multiple in a compatible way
  // also make sure to set the correct font and text styles so our HTML matches
  return <p ref={pRef} style={{
    color: 'fillStyle' in props && typeof props.fillStyle === 'string' ? props.fillStyle : 'black',
    font,
    direction,
    margin: 0,
  }}>{props.text}</p>;
});
