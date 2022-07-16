import React, { CSSProperties, useEffect, useRef } from 'react';
import { ImageProps } from './ImagePanel';
import { TextProps } from './TextPanel';
import { CanvasColor, ChildrenOfType, DrawCB, SetReference } from './UtilityFunctions';
import { VideoProps } from './VideoPanel';

type StyleProps = Pick<CSSProperties,
  'margin' | 'marginTop' | 'marginBottom' | 'marginLeft' | 'marginRight' |
  'padding' | 'paddingTop' | 'paddingBottom' | 'paddingLeft' | 'paddingRight' |
  'placeItems' | 'placeSelf' | 'placeContent' |
  'alignContent' | 'alignItems' | 'alignSelf' |
  'flex' | 'flexBasis' | 'flexDirection' | 'flexFlow' | 'flexGrow' | 'flexShrink' | 'flexWrap' |
  'inset' | 'left' | 'top' | 'right' | 'bottom' |
  'gap' | 'display' | 'width' | 'height'>;

export type BasePanelProps = Partial<CanvasTextDrawingStyles> & Partial<CanvasShadowStyles> & StyleProps & {
  fillStyle?: CanvasColor;
  strokeStyle?: CanvasColor;
  children?: ChildrenOfType<BasePanelProps | ImageProps | VideoProps | TextProps>;
};

export default React.forwardRef<DrawCB, BasePanelProps>(({ children, fillStyle, strokeStyle, ...styleProps }, ref) => {
  const divRef = useRef<HTMLDivElement>(null);
  const childrenRef = useRef<DrawCB[]>([]);

  useEffect(() => {
    const divElement = divRef.current;

    if (divElement && ref) {
      SetReference(ref, (ctx: CanvasRenderingContext2D) => {
        const dx = divElement.offsetLeft;
        const dy = divElement.offsetTop;
        const dw = divElement.clientWidth;
        const dh = divElement.clientHeight;

        if (fillStyle) {
          if (fillStyle === 'transparent')
            ctx.clearRect(dx, dy, dw, dh);
          else {
            const prevStyle = ctx.fillStyle;
            ctx.fillStyle = fillStyle;
            ctx.fillRect(dx, dy, dw, dh);
            ctx.fillStyle = prevStyle;
          }
        }

        if (strokeStyle) {
          const prevStyle = ctx.strokeStyle;
          ctx.strokeStyle = strokeStyle;
          ctx.strokeRect(dx, dy, dw, dh);
          ctx.strokeStyle = prevStyle;
        }

        if (childrenRef.current)
          for (const draw of childrenRef.current)
            draw(ctx);
      });
    }
  }, [ref, divRef, childrenRef, fillStyle, strokeStyle]);

  return <div ref={divRef} style={{ ...styleProps, backgroundColor: fillStyle ? (typeof fillStyle === 'string' ? fillStyle : 'magenta') : undefined}}>
    {children && React.Children.map(children, (Child, index) => (
      <Child.type
        {...Child.props}
        ref={(ref: DrawCB) => (childrenRef.current[index] = ref)}
      />
    ))}
  </div>;
});
