import React, { useEffect, useRef, useState } from 'react';
import BasePanel, { BasePanelProps } from './GUI/BasePanel';
import ImagePanel from './GUI/ImagePanel';
import TextPanel from './GUI/TextPanel';
import { CanvasColor, DrawCB } from './GUI/UtilityFunctions';
import VideoPanel from './GUI/VideoPanel';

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
      overflow: 'hidden'
    }}>
      <BasePanel ref={basePanelRef} {...props}>
        {children}
      </BasePanel>
    </div>
  </>;
});

export default function Canvas() {
  const ctxRef = useRef<CanvasRenderingContext2D>(null);
  const [funkyBackground, setBackground] = useState<CanvasColor>('hsl(300, 100%, 50%)');

  useEffect(() => {
    const ctx = ctxRef.current;
    if (ctx) {

      let animFrameID = requestAnimationFrame((start) => {
        const doTheThing = (currentTime: number) => {
          const range = (((currentTime - start) % 2000) / 2000);

          const grd = ctx.createRadialGradient(
            200 + Math.cos(range) * 70,
            Math.sin(range) * 50,
            5,
            200 + Math.sin(range) * 90,
            20,
            300
          );
          grd.addColorStop(0, "black");
          grd.addColorStop(0.3, "magenta");
          grd.addColorStop(0.5, "blue");
          grd.addColorStop(0.6, "green");
          grd.addColorStop(0.8, "yellow");
          grd.addColorStop(1, "steelblue");
          setBackground(grd);

          animFrameID = requestAnimationFrame(doTheThing);
        };
        doTheThing(start);
      });
      return () => { cancelAnimationFrame(animFrameID); }
    }
  }, [ctxRef]);

  return (
    <GUI ref={ctxRef} fillStyle={funkyBackground}>
      <BasePanel display='flex' padding='8px 32px' gap={8} flexDirection='column' alignItems='flex-end'>
        <BasePanel fillStyle='#F0000090' padding={16}>
          <TextPanel text='This is a GUI!' font="48px cursive" strokeStyle='goldenrod'/>
        </BasePanel>
        <BasePanel fillStyle='green' >
          <ImagePanel src='logo192.png' />
        </BasePanel>
        <BasePanel fillStyle='saddlebrown'>
          <VideoPanel src='Big_Buck_Bunny_360_10s_30MB.mp4' autoplay muted loop />
        </BasePanel>
      </BasePanel>
      <BasePanel fillStyle='rgba(127,127,0,0.8)' marginTop={-28} height={20} />
    </GUI>
  );
}
