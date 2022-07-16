import React, { useEffect, useRef } from 'react';
import { DrawCB, SetReference } from './UtilityFunctions';

export type VideoProps = {
  srcRect?: [number, number, number, number];
} & Pick<HTMLVideoElement, 'src'> & Partial<Pick<HTMLVideoElement, 'width' | 'height' | 'autoplay' | 'muted' | 'loop'>>;

export default React.forwardRef<DrawCB, VideoProps>(({ srcRect, autoplay, ...props }, ref) => {
  const imgRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (img && ref) {
      SetReference(ref, (ctx: CanvasRenderingContext2D) => {

        const dx = img.offsetLeft;
        const dy = img.offsetTop;
        const dw = img.width || img.videoWidth;
        const dh = img.height || img.videoHeight;


        if (srcRect)
          ctx.drawImage(img, ...srcRect, dx, dy, dw, dh);
        else
          ctx.drawImage(img, dx, dy, dw, dh);
      });
    }
  }, [ref, srcRect, props]);

  return <video ref={imgRef} autoPlay={autoplay} {...props} />
});
