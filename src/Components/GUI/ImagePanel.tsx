import React, { useEffect, useRef } from 'react';
import { DrawCB, SetReference } from './UtilityFunctions';

export type ImageProps = {
  srcRect?: [number, number, number, number];
} & Pick<HTMLImageElement, 'src'> & Partial<Pick<HTMLImageElement, 'width' | 'height'>>;

export default React.forwardRef<DrawCB, ImageProps>(({ srcRect, ...props }, ref) => {
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    if (img && ref) {
      SetReference(ref, (ctx: CanvasRenderingContext2D) => {
        const dx = img.offsetLeft;
        const dy = img.offsetTop;
        const dw = img.width;
        const dh = img.height;

        if (srcRect)
          ctx.drawImage(img, ...srcRect, dx, dy, dw, dh);
        else
          ctx.drawImage(img, dx, dy, dw, dh);
      });
    }
  }, [ref, srcRect, props]);

  return <img ref={imgRef} {...props} />
});
