import { forwardRef, useEffect, useRef } from 'react';
import './Canvas.scss';
import { SetReference } from './GUI/UtilityFunctions';

export interface TimingInfo {
  elapsedTime: number;
  currentTime: number;
  deltaTime: number;
}

interface CanvasProps {
  onDraw?: null | ((gl: WebGL2RenderingContext, timing: TimingInfo) => void);
}

const Canvas = forwardRef<WebGL2RenderingContext, CanvasProps>(({ onDraw, ...props }, ref) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<WebGL2RenderingContext | null>(null);

  // Creates a simple draw loop and calls the desired draw
  // function contained in props, providing the webGL context
  // and relevant timings
  useEffect(() => {
    const ctx = ctxRef.current;
    if (ctx && onDraw) {
      let animID = requestAnimationFrame((initialTimeStamp) => {
        let prevFrameTimeStamp = initialTimeStamp;
        const drawLoop = (currentTime: number) => {
          const timing: TimingInfo = {
            currentTime,
            elapsedTime: currentTime - initialTimeStamp,
            deltaTime: currentTime - prevFrameTimeStamp,
          };
          prevFrameTimeStamp = currentTime;

          onDraw(ctx, timing);

          animID = requestAnimationFrame(drawLoop);
        };
        drawLoop(initialTimeStamp);
      });

      return () => {
        console.warn('TODO: clean up old canvas if one exists?');
        cancelAnimationFrame(animID);
      };
    }
  }, [ctxRef, onDraw]);

  useEffect(() => {
    const gl = ctxRef.current;
    if (gl && ref) {
      SetReference(ref, gl);
    }
  }, [ref, ctxRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) {
      const gl = canvas.getContext('webgl2', { premultipliedAlpha: false });
      if (!gl)
        throw new Error('failed to create webgl context');
      SetReference(ctxRef, gl);

      const onresize = () => {
        const dpr = window.devicePixelRatio;
        const displayWidth = Math.round(canvas.clientWidth * dpr);
        const displayHeight = Math.round(canvas.clientHeight * dpr);

        // Check if the canvas is not the same size.
        if (canvas.width !== displayWidth ||
          canvas.height !== displayHeight) {
          // Make the canvas the same size
          canvas.width = displayWidth;
          canvas.height = displayHeight;
        }
      }
      onresize();
      window.onresize = onresize;
    }
  }, [canvasRef]);

  return (
    <div className="Canvas">
      <canvas ref={canvasRef} />
    </div>
  );
});

export default Canvas;