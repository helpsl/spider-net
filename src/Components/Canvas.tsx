import React, { CSSProperties, useEffect, useRef, useState } from 'react';
import './Canvas.scss';

type ChildrenOfType<T> = React.ReactElement<T> | React.ReactElement<T>[];

type StyleProps = Pick<CSSProperties, 'placeItems' | 'placeSelf' | 'placeContent' | 'flex' | 'flexBasis' | 'flexDirection' | 'flexFlow' | 'flexGrow' | 'flexShrink' | 'flexWrap' | 'alignContent' | 'alignItems' | 'alignSelf' | 'left' | 'top' | 'right' | 'bottom' | 'inset' | 'gap' | 'display' | 'padding' | 'margin' | 'width' | 'height'>;

type BasePanelProps = StyleProps & {
  fillStyle?: string | CanvasGradient | CanvasPattern;
  strokeStyle?: string | CanvasGradient | CanvasPattern;
  children?: ChildrenOfType<BasePanelProps>;
};

type DrawCB = (ctx: CanvasRenderingContext2D) => void;


const BasePanel = React.forwardRef<DrawCB, BasePanelProps>(({ children, fillStyle, strokeStyle, ...styleProps }, ref) => {
  const divRef = useRef<HTMLDivElement>(null);
  const childrenRef = useRef<DrawCB[]>([]);

  useEffect(() => {
    const divElement = divRef.current;

    if (divElement) {
      const drawFunc = (ctx: CanvasRenderingContext2D) => {
        if (fillStyle)
          ctx.fillStyle = fillStyle;

        if (strokeStyle)
          ctx.strokeStyle = strokeStyle;

        if (fillStyle)
          ctx.fillRect(divElement.offsetLeft, divElement.offsetTop, divElement.clientWidth, divElement.clientHeight);

        if (childrenRef.current)
          for (const draw of childrenRef.current)
            draw(ctx);
      };

      if (ref) {
        if (typeof ref === 'function')
          ref(drawFunc);
        else
          ref.current = drawFunc;
      }
    }
  }, [divRef, childrenRef, fillStyle, strokeStyle]);

  return <div ref={divRef} style={styleProps}>
    {children && React.Children.map(children, (Child, index) => (
      <Child.type
        {...Child.props}
        ref={(ref: DrawCB) => (childrenRef.current[index] = ref)}
      />
    ))}
  </div>;
});

const GUI = React.forwardRef<CanvasRenderingContext2D, BasePanelProps>(({ children, ...props }, ref) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const basePanelRef = useRef<DrawCB>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const basePanel = basePanelRef.current;
    const container = containerRef.current;
    if (canvas && basePanel && container) {
      const ctx = canvas.getContext('2d');
      if (!ctx)
        throw new Error('Failed to acquire 2d canvas');

      if (ref) {
        if (typeof ref === 'function')
          ref(ctx);
        else
          ref.current = ctx;
      }

      let animationFrame = requestAnimationFrame((begin) => {
        const drawFunc = () => {
          canvas.width = container.clientWidth;
          canvas.height = container.clientHeight;

          basePanel(ctx);

          animationFrame = requestAnimationFrame(drawFunc);
        };

        drawFunc();
      });

      return () => {
        cancelAnimationFrame(animationFrame);
      };
    }

  }, [ref, canvasRef, basePanelRef, props]);

  return <>
    <canvas ref={canvasRef} />
    <div ref={containerRef} style={{
      visibility: 'hidden',
      position: 'fixed',
      top: 0,
      left: 0,
      //width: '100vw',
      //height: '100vh',
    }}>
      <BasePanel ref={basePanelRef} {...props}>
        {children}
      </BasePanel>
    </div>
  </>;
});

export default function Canvas() {
  const ctxRef = useRef<CanvasRenderingContext2D>(null);
  const [funkyBackground, setBackground] = useState<BasePanelProps['fillStyle']>('hsl(300, 100%, 50%)');

  useEffect(() => {
    const ctx = ctxRef.current;
    if (ctx) {
      const grd = ctx.createRadialGradient(75, 50, 5, 90, 60, 100);
      grd.addColorStop(0, "black");
      grd.addColorStop(0.3, "magenta");
      grd.addColorStop(0.5, "blue");
      grd.addColorStop(0.6, "green");
      grd.addColorStop(0.8, "yellow");
      grd.addColorStop(1, "red");
      setBackground(grd);
    }
  }, [ctxRef]);

  return (
    <GUI ref={ctxRef} fillStyle={funkyBackground}>
      <BasePanel display='flex' padding={32} gap={8}>
        <BasePanel fillStyle='#F00' width={32} height={32} />
        <BasePanel fillStyle='green' width={32} height={32} />
        <BasePanel fillStyle='lightsteelblue' width={32} height={32} />
      </BasePanel>
      <BasePanel fillStyle='rgba(127,127,0,0.8)' width='100%' height={20} />
    </GUI>
  );
}
