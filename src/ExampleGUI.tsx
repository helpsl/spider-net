import { useEffect, useRef, useState } from 'react';
import BasePanel from './Components/GUI/BasePanel';
import GUI from './Components/GUI';
import ImagePanel from './Components/GUI/ImagePanel';
import TextPanel from './Components/GUI/TextPanel';
import { CanvasColor } from './Components/GUI/UtilityFunctions';
import VideoPanel from './Components/GUI/VideoPanel';

export default function ExampleGUI() {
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
      return () => { cancelAnimationFrame(animFrameID); };
    }
  }, [ctxRef]);

  return (
    <div style={{ position: 'relative', margin: 'auto' }}>
      <GUI ref={ctxRef} fillStyle={funkyBackground}>
        <BasePanel display='flex' padding='8px 32px' gap={8} flexDirection='column' alignItems='flex-end'>
          <BasePanel fillStyle='#F0000090' padding={16}>
            <TextPanel text='This is a GUI!' font="48px cursive" strokeStyle='goldenrod' />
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
    </div>
  );
}
