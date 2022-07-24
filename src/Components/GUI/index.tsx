import React, { useEffect, useRef } from 'react';
import BasePanel, { BasePanelProps } from './BasePanel';
import { DrawCB } from './UtilityFunctions';

export default React.forwardRef<CanvasRenderingContext2D, BasePanelProps>(({ children, ...props }, ref) => {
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
    <canvas ref={canvasRef} style={{
      pointerEvents: 'all',
      width: 'max-content',
      height: 'max-content',
    }} />
    <div ref={containerRef} style={{
      visibility: 'hidden',
      position: 'absolute',
      width: 'max-content',
      height: 'max-content',
      pointerEvents: 'none',
      overflow: 'hidden',
      top: 0,
      left: 0
    }}>
      <BasePanel ref={basePanelRef} {...props}>
        {children}
      </BasePanel>
    </div>
  </>;
});
